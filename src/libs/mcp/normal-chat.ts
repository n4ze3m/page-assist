import { cleanUrl } from "@/libs/clean-url"
import {
  normalizeToolContent,
  parseMcpToolName,
  toStoredToolCalls
} from "@/libs/mcp/utils"
import { pageAssistModel } from "@/models"
import { ChatDocuments } from "@/models/ChatTypes"
import { getOllamaURL, systemPromptForNonRagOption } from "@/services/ollama"
import { generateTitleInBackground } from "@/services/title"
import { resolveHistorySaveId } from "@/utils/chat-session"
import { type ChatHistory, type Message } from "@/store/option"
import { generateHistory } from "@/utils/generate-history"
import { humanMessageFormatter } from "@/utils/human-message"
import { systemPromptFormatter } from "@/utils/system-message"
import { getMemoriesAsContext } from "@/db/dexie/memory"
import { useStoreMessageOption } from "@/store/option"
import { AIMessage, HumanMessage, ToolMessage } from "@langchain/core/messages"
import { concat } from "@langchain/core/utils/stream"
import { getConfiguredMcpServers, createMcpClient } from "./client"
import { getMcpMaxToolRounds, getWebFetchPrivateApproval } from "./limits"
import { McpServer, McpToolExecutionMode } from "./types"
import { updateMcpServer } from "@/db/dexie/mcp"
import { isWebMcpServer, setWebMcpToolMode } from "@/services/webmcp"
import {
  McpBootstrapError,
  getMcpErrorMessage,
  isAbortLikeError
} from "./errors"
import {
  generateID,
  getPromptById,
  saveHistory,
  saveMessage,
  updateChatHistoryCreatedAt,
  updateLastUsedModel,
  updateLastUsedPrompt
} from "@/db/dexie/helpers"
import { getModelNicknameByID } from "@/db/dexie/nickname"
import { updatePageTitle } from "@/utils/update-page-title"
import {
  isReasoningEnded,
  isReasoningStarted,
  mergeReasoningContent
} from "@/libs/reasoning"
import { createMemoryTool, isMemoryEnabled, isMemoryToolEnabled } from "./tools/memory-tool"
import { createWebSearchTool } from "./tools/web-search-tool"
import { createWebFetchTool } from "./tools/web-fetch-tool"
import {
  WEB_FETCH_TOOL_NAME,
  getPrivateWebFetchUrl
} from "./tools/web-fetch-access"

type SetMessages = (messages: Message[] | ((prev: Message[]) => Message[])) => void
type SetHistory = (history: ChatHistory) => void

type RunMcpNormalChatParams = {
  selectedModel: string
  useOCR: boolean
  selectedSystemPrompt: string
  currentChatModelSettings: any
  setMessages: SetMessages
  setHistory: SetHistory
  setIsProcessing: (value: boolean) => void
  setStreaming: (value: boolean) => void
  setActionInfo: (value: any) => void
  historyId: string | null
  conversationId?: string | null
  setHistoryId: (id: string) => void
  uploadedFiles?: any[]
  images?: string[]
  temporaryChat?: boolean
  requireMcpApproval?: boolean
  messageSource?: "copilot" | "web-ui"
  webSearchAsTool?: boolean
  extraMcpServers?: McpServer[]
  extraSystemPrompt?: string
  normalizeMcpToolCallArgs?: (toolName: string, args: unknown) => unknown
}

const createAssistantMessage = ({
  id,
  selectedModel,
  modelName,
  modelImage
}: {
  id: string
  selectedModel: string
  modelName?: string
  modelImage?: string
}): Message => ({
  isBot: true,
  createdAt: Date.now(),
  name: selectedModel,
  message: "▋",
  sources: [],
  id,
  modelImage,
  modelName
})

const createUserDocuments = (uploadedFiles?: any[]): ChatDocuments =>
  uploadedFiles?.map((file) => ({
    type: "file",
    filename: file.filename,
    fileSize: file.size,
    processed: file.processed
  })) || []

const STREAM_THROTTLE_MS = 50

const createAbortError = () => {
  const error = new Error("The operation was aborted.")
  error.name = "AbortError"
  return error
}

type McpApprovalDecision = {
  approved: boolean
  reason?: string
  alwaysAllow?: boolean
}

/**
 * Remembers an "always allow" decision so the same tool stops asking. WebMCP
 * tools are stored per site; every other server keeps it on its own record.
 */
const rememberToolExecutionMode = async (
  server: McpServer | undefined,
  toolName: string,
  executionMode: McpToolExecutionMode
) => {
  if (!server) return

  try {
    if (isWebMcpServer(server)) {
      if (!server.url) return
      await setWebMcpToolMode(server.url, toolName, executionMode)
      return
    }

    const cachedTools = server.cachedTools ?? []
    const nextTools = cachedTools.some((tool) => tool.name === toolName)
      ? cachedTools.map((tool) =>
          tool.name === toolName ? { ...tool, executionMode } : tool
        )
      : [...cachedTools, { name: toolName, executionMode }]

    await updateMcpServer({ id: server.id, cachedTools: nextTools })
  } catch (error) {
    console.error("Could not save the tool permission", error)
  }
}

const waitForMcpToolApproval = ({
  signal,
  toolCallId,
  toolName,
  serverName,
  args,
  canAlwaysAllow
}: {
  signal: AbortSignal
  toolCallId: string
  toolName: string
  serverName?: string
  args?: unknown
  canAlwaysAllow?: boolean
}) =>
  new Promise<McpApprovalDecision>((resolve, reject) => {
    let settled = false

    const clearPendingApproval = () => {
      const currentApproval = useStoreMessageOption.getState().pendingMcpApproval
      if (currentApproval?.toolCallId === toolCallId) {
        useStoreMessageOption.getState().setPendingMcpApproval(null)
      }
    }

    const cleanup = () => {
      signal.removeEventListener("abort", handleAbort)
      clearPendingApproval()
    }

    const settle = (result: McpApprovalDecision | "abort") => {
      if (settled) {
        return
      }

      settled = true
      cleanup()

      if (result === "abort") {
        reject(createAbortError())
        return
      }

      resolve(result)
    }

    const handleAbort = () => settle("abort")

    if (signal.aborted) {
      settle("abort")
      return
    }

    useStoreMessageOption.getState().setPendingMcpApproval({
      toolCallId,
      toolName,
      serverName,
      args,
      canAlwaysAllow,
      approve: (options?: { alwaysAllow?: boolean }) =>
        settle({ approved: true, alwaysAllow: options?.alwaysAllow === true }),
      reject: (reason?: string) =>
        settle({
          approved: false,
          reason
        })
    })

    signal.addEventListener("abort", handleAbort, { once: true })
  })

const streamModelResponse = async ({
  runnable,
  messages,
  signal,
  onToken
}: {
  runnable: any
  messages: any[]
  signal: AbortSignal
  onToken: (payload: { text: string; reasoningTimeTaken: number }) => void
}) => {
  let generationInfo: any | undefined = undefined
  let fullText = ""
  let timetaken = 0
  let count = 0
  let reasoningStartTime: Date | null = null
  let reasoningEndTime: Date | null = null
  let apiReasoning = false
  let finalChunk: any
  let lastFlushTime = 0
  let pendingFlush = false

  const chunks = await runnable.stream(messages, {
    signal,
    callbacks: [
      {
        handleLLMEnd(output: any) {
          try {
            generationInfo = output?.generations?.[0][0]?.generationInfo
          } catch (error) {
            console.error("handleLLMEnd error", error)
          }
        }
      }
    ]
  })

  for await (const chunk of chunks) {
    finalChunk = finalChunk ? concat(finalChunk, chunk) : chunk

    if (chunk?.additional_kwargs?.reasoning_content) {
      const reasoningContent = mergeReasoningContent(
        fullText,
        chunk?.additional_kwargs?.reasoning_content || ""
      )
      fullText = reasoningContent
      apiReasoning = true
    }

    if (apiReasoning && chunk?.content) {
      fullText += "</think>"
      apiReasoning = false
    }

    fullText += chunk?.content || ""

    if (isReasoningStarted(fullText) && !reasoningStartTime) {
      reasoningStartTime = new Date()
    }

    if (reasoningStartTime && !reasoningEndTime && isReasoningEnded(fullText)) {
      reasoningEndTime = new Date()
      timetaken = reasoningEndTime.getTime() - reasoningStartTime.getTime()
    }

    const now = Date.now()
    if (count === 0 || now - lastFlushTime >= STREAM_THROTTLE_MS) {
      onToken({
        text: fullText,
        reasoningTimeTaken: timetaken
      })
      lastFlushTime = now
      pendingFlush = false
    } else {
      pendingFlush = true
    }
    count++
  }

  if (apiReasoning) {
    fullText += "</think>"
    apiReasoning = false
  }

  if (pendingFlush) {
    onToken({
      text: fullText,
      reasoningTimeTaken: timetaken
    })
  }

  if (count === 0) {
    throw new Error("The model did not return any response.")
  }

  const aiMessage = new AIMessage({
    content: finalChunk?.content ?? fullText,
    additional_kwargs: finalChunk?.additional_kwargs,
    tool_calls: finalChunk?.tool_calls,
    response_metadata: finalChunk?.response_metadata,
    usage_metadata: finalChunk?.usage_metadata
  })

  return {
    aiMessage,
    generationInfo,
    fullText,
    reasoningTimeTaken: timetaken
  }
}

export const runMcpNormalChatMode = async (
  message: string,
  image: string,
  isRegenerate: boolean,
  messages: Message[],
  history: ChatHistory,
  signal: AbortSignal,
  {
    selectedModel,
    useOCR,
    selectedSystemPrompt,
    currentChatModelSettings,
    setMessages,
    setHistory,
    setIsProcessing,
    setStreaming,
    setActionInfo,
    historyId,
    conversationId,
    setHistoryId,
    uploadedFiles,
    images: inputImages,
    temporaryChat = false,
    requireMcpApproval = false,
    messageSource = "web-ui",
    webSearchAsTool = false,
    extraMcpServers = [],
    extraSystemPrompt,
    normalizeMcpToolCallArgs
  }: RunMcpNormalChatParams
) => {
  const activeConversationId = resolveHistorySaveId(conversationId, historyId)
  const baseServers = await getConfiguredMcpServers()
  const configuredServers = [
    ...baseServers,
    ...extraMcpServers.filter(
      (extra) => !baseServers.some((base) => base.id === extra.id)
    )
  ]
  const memoryEnabled = await isMemoryEnabled()
  const memoryToolEnabled = await isMemoryToolEnabled()

  if (configuredServers.length === 0 && !memoryEnabled && !webSearchAsTool) {
    return false
  }

  const url = await getOllamaURL()
  const ollama = await pageAssistModel({
    model: selectedModel,
    baseUrl: cleanUrl(url),
    conversationId: activeConversationId
  })

  if (
    typeof ollama?.bindTools !== "function" ||
    ollama?._llmType?.() === "chrome-ai"
  ) {
    if (configuredServers.length > 0 || webSearchAsTool) {
      throw new McpBootstrapError(
        "The selected model does not support MCP tools. Choose an Ollama or OpenAI-compatible tool-calling model."
      )
    }
    return false
  }

  const prompt = await systemPromptForNonRagOption()
  const selectedPrompt = await getPromptById(selectedSystemPrompt)
  let promptId: string | undefined = selectedSystemPrompt
  let promptContent: string | undefined = undefined

  const processedImages = (inputImages || []).map((currentImage) => {
    if (currentImage.length > 0 && !currentImage.startsWith("data:image")) {
      return `data:image/jpeg;base64,${currentImage.split(",")[1]}`
    }

    return currentImage
  })

  if (image.length > 0 && !image.startsWith("data:image")) {
    image = `data:image/jpeg;base64,${image.split(",")[1]}`
  }

  const userImages =
    processedImages.length > 0 ? processedImages : image ? [image] : []

  const modelInfo = await getModelNicknameByID(selectedModel)
  const userEntry = {
    role: "user" as const,
    createdAt: Date.now(),
    content: message,
    image: userImages[0],
    images: userImages
  }
  const userDocuments = createUserDocuments(uploadedFiles)

  let uiMessages = isRegenerate
    ? [...messages]
    : [
      ...messages,
      {
        isBot: false,
        createdAt: Date.now(),
        name: "You",
        message,
        sources: [],
        images: userImages,
        modelImage: modelInfo?.model_avatar,
        modelName: modelInfo?.model_name || selectedModel,
        documents: userDocuments
      }
    ]
  let uiHistory = [...history]
  let historyWithUser = [...history, userEntry]
  let nextTimeOffset = 0
  let activeHistoryId = historyId
  let provisionalHistoryTitle: string | null = null
  let currentAssistantId = generateID()
  let finalAssistantText = ""
  // Text streamed into the current assistant row so far. Cleared once the
  // stream finishes, so it is only set when a response gets cut off.
  let partialAssistantText = ""
  // Set once the prompt is saved and shown. Before that a failure leaves
  // nothing on screen or in the database to reconcile.
  let turnStarted = false

  const syncMessages = (nextMessages: Message[]) => {
    uiMessages = nextMessages
    setMessages(nextMessages)
  }

  const syncHistory = (nextHistory: ChatHistory) => {
    uiHistory = nextHistory
    setHistory(nextHistory)
  }

  const appendAssistantPlaceholder = () => {
    currentAssistantId = generateID()
    // the new row starts empty: earlier text belongs to the row before it
    finalAssistantText = ""
    partialAssistantText = ""
    syncMessages([
      ...uiMessages,
      createAssistantMessage({
        id: currentAssistantId,
        selectedModel,
        modelImage: modelInfo?.model_avatar,
        modelName: modelInfo?.model_name || selectedModel
      })
    ])
  }

  const updateAssistantRow = (updater: (message: Message) => Message) => {
    syncMessages(
      uiMessages.map((currentMessage) =>
        currentMessage.id === currentAssistantId
          ? updater(currentMessage)
          : currentMessage
      )
    )
  }

  const contentArray: any[] = [
    {
      text: message,
      type: "text"
    }
  ]

  userImages.forEach((currentImage) => {
    contentArray.push({
      image_url: currentImage,
      type: "image_url"
    })
  })

  let humanMessage = await humanMessageFormatter({
    content: contentArray,
    model: selectedModel,
    useOCR
  })

  const applicationChatHistory = await generateHistory(history, selectedModel)
  let isMemoryContextAdded = false
  let memoryContext = ""
  if (memoryEnabled) {
    const memoryContextRes = await getMemoriesAsContext()
    if (memoryContextRes) {
      memoryContext = `\n\n\n${memoryContextRes}`
    }
  }
  if (prompt && !selectedPrompt) {
    applicationChatHistory.unshift(
      await systemPromptFormatter({
        content: prompt + memoryContext
      })
    )
    isMemoryContextAdded = true
  }

  const isTempSystemprompt =
    currentChatModelSettings.systemPrompt &&
    currentChatModelSettings.systemPrompt?.trim().length > 0

  if (!isTempSystemprompt && selectedPrompt) {
    applicationChatHistory.unshift(
      await systemPromptFormatter({
        content: selectedPrompt.content + memoryContext
      })
    )
    promptContent = selectedPrompt.content
    isMemoryContextAdded = true
  }

  if (isTempSystemprompt) {
    applicationChatHistory.unshift(
      await systemPromptFormatter({
        content: currentChatModelSettings.systemPrompt + memoryContext
      })
    )
    promptContent = currentChatModelSettings.systemPrompt
    isMemoryContextAdded = true
  }

  if (memoryEnabled && !isMemoryContextAdded) {
    const memoryContext = await getMemoriesAsContext()
    if (memoryContext) {
      applicationChatHistory.push(
        await systemPromptFormatter({
          content: memoryContext
        })
      )
  }
  }

  if (extraSystemPrompt && extraSystemPrompt.trim().length > 0) {
    applicationChatHistory.unshift(
      await systemPromptFormatter({
        content: extraSystemPrompt
      })
    )
  }

  const hasMcpServers = configuredServers.length > 0
  const client = hasMcpServers ? createMcpClient(configuredServers) : null
  let boundModel: any

  try {
    const tools = hasMcpServers ? await client!.getTools() : []
    const approvedPrivateFetchUrls = new Set<string>()
    const requirePrivateFetchApproval = await getWebFetchPrivateApproval()

    if (memoryEnabled && memoryToolEnabled) {
      tools.push(createMemoryTool())
    }

    if (webSearchAsTool) {
      tools.push(createWebSearchTool())
      tools.push(
        createWebFetchTool({
          approvedPrivateUrls: approvedPrivateFetchUrls,
          requirePrivateApproval: requirePrivateFetchApproval
        })
      )
    }

    if (tools.length === 0) {
      return false
    }

    try {
      boundModel = ollama.bindTools(tools)
    } catch (error) {
      throw new McpBootstrapError(
        "The selected model could not bind MCP tools.",
        error
      )
    }

    if (!temporaryChat) {
      if (!activeHistoryId) {
        const provisionalTitle = message?.trim() || "Untitled Chat"
        const createdHistory = await saveHistory(
          provisionalTitle,
          false,
          messageSource,
          undefined,
          activeConversationId
        )
        activeHistoryId = createdHistory.id
        provisionalHistoryTitle = createdHistory.title
        setHistoryId(createdHistory.id)
        updatePageTitle(provisionalTitle)
      }

      if (!isRegenerate && activeHistoryId) {
        await saveMessage({
          history_id: activeHistoryId,
          name: selectedModel,
          role: "user",
          content: message,
          images: userImages,
          time: ++nextTimeOffset,
          message_type: "normal",
          documents: userDocuments
        })
      }

      if (activeHistoryId) {
        await updateLastUsedModel(activeHistoryId, selectedModel)
        if (promptId || promptContent) {
          await updateLastUsedPrompt(activeHistoryId, {
            prompt_content: promptContent,
            prompt_id: promptId
          })
        }
      }
    }

    turnStarted = true
    appendAssistantPlaceholder()

    let lcConversation: any[] = [...applicationChatHistory, humanMessage]
    const maxToolRounds = await getMcpMaxToolRounds()
    let toolRounds = 0

    while (true) {
      setIsProcessing(true)
      // Once the tool-call budget is spent, ask for a final answer and stop
      // running tools, so a model that keeps calling tools can't loop forever.
      const toolLimitReached = toolRounds >= maxToolRounds
      const {
        aiMessage,
        fullText: streamedText,
        generationInfo,
        reasoningTimeTaken
      } = await streamModelResponse({
        runnable: boundModel,
        messages: toolLimitReached
          ? [
              ...lcConversation,
              new HumanMessage(
                `You have reached the tool-call limit (${maxToolRounds} rounds). Do not call any more tools. Answer now using the information you already have, and say briefly if anything is incomplete.`
              )
            ]
          : lcConversation,
        signal,
        onToken: ({ text, reasoningTimeTaken: currentReasoningTimeTaken }) => {
          if (!text.trim()) {
            return
          }

          partialAssistantText = text
          updateAssistantRow((currentMessage) => ({
            ...currentMessage,
            message: `${text}▋`,
            reasoning_time_taken: currentReasoningTimeTaken
          }))
        }
      })

      partialAssistantText = ""
      const fullText =
        toolLimitReached && !streamedText.trim()
          ? `Stopped after reaching the MCP tool-call limit (${maxToolRounds} rounds). You can raise this limit in Settings → MCP.`
          : streamedText
      finalAssistantText = fullText
      const storedToolCalls = toolLimitReached ? [] : toStoredToolCalls(
        (aiMessage as any).tool_calls || [],
        (aiMessage as any).additional_kwargs?.tool_call_extra_content || {}
      ).map((toolCall) => ({
        ...toolCall,
        args: normalizeMcpToolCallArgs
          ? normalizeMcpToolCallArgs(
              toolCall.displayName ||
                parseMcpToolName(toolCall.name).displayName,
              toolCall.args
            )
          : toolCall.args
      }))

      if (storedToolCalls.length === 0) {
        const assistantHistoryEntry = {
          role: "assistant" as const,
          createdAt: Date.now(),
          content: fullText
        }

        updateAssistantRow((currentMessage) => ({
          ...currentMessage,
          message: fullText,
          generationInfo,
          reasoning_time_taken: reasoningTimeTaken
        }))

        syncHistory([...historyWithUser, assistantHistoryEntry])

        if (!temporaryChat && activeHistoryId) {
          await saveMessage({
            history_id: activeHistoryId,
            name: selectedModel,
            role: "assistant",
            content: fullText,
            images: [],
            source: [],
            time: ++nextTimeOffset,
            message_type: "normal",
            generationInfo,
            reasoning_time_taken: reasoningTimeTaken
          })

          await updateChatHistoryCreatedAt(activeHistoryId)

          if (provisionalHistoryTitle) {
            generateTitleInBackground({
              historyId: activeHistoryId,
              model: selectedModel,
              history: [...historyWithUser, assistantHistoryEntry],
              provisionalTitle: provisionalHistoryTitle
            })
          }
        }

        break
      }

      const assistantToolCallEntry = {
        role: "assistant" as const,
        createdAt: Date.now(),
        content: fullText,
        messageKind: "assistant_tool_calls" as const,
        toolCalls: storedToolCalls
      }

      updateAssistantRow((currentMessage) => ({
        ...currentMessage,
        message: fullText,
        messageKind: "assistant_tool_calls",
        toolCalls: storedToolCalls,
        reasoning_time_taken: reasoningTimeTaken,
        generationInfo: undefined,
        sources: []
      }))

      historyWithUser = [...historyWithUser, assistantToolCallEntry]
      syncHistory(historyWithUser)

      const pendingDbWrites: Promise<any>[] = []

      if (!temporaryChat && activeHistoryId) {
        pendingDbWrites.push(
          saveMessage({
            history_id: activeHistoryId,
            name: selectedModel,
            role: "assistant",
            content: fullText,
            images: [],
            source: [],
            time: ++nextTimeOffset,
            message_type: "normal",
            messageKind: "assistant_tool_calls",
            toolCalls: storedToolCalls,
            reasoning_time_taken: reasoningTimeTaken
          })
        )
      }

      const toolMessages: ToolMessage[] = []

      for (const toolCall of storedToolCalls) {
        const parsedTool = parseMcpToolName(toolCall.name)

        try {
          const lowerCallName = toolCall.name.toLowerCase()
          const tool = tools.find((currentTool) => currentTool.name === toolCall.name)
            ?? tools.find((currentTool) => currentTool.name.toLowerCase() === lowerCallName)
            ?? tools.find((currentTool) => parseMcpToolName(currentTool.name).displayName === toolCall.name)
            ?? tools.find((currentTool) => parseMcpToolName(currentTool.name).displayName.toLowerCase() === lowerCallName)
          if (!tool) {
            throw new Error(`Tool "${toolCall.name}" is no longer available.`)
          }

          // Private addresses need approval even when the MCP approval setting
          // is off, because page content can steer this tool.
          const privateFetchUrl =
            requirePrivateFetchApproval && tool.name === WEB_FETCH_TOOL_NAME
              ? getPrivateWebFetchUrl(toolCall.args)
              : undefined

          if (requireMcpApproval || privateFetchUrl) {
            const shouldRequireApproval =
              (tool as any)?.metadata?.executionMode !== "allow"

            if (shouldRequireApproval) {
              // Tool names carry the server name with spaces replaced, so match
              // both spellings to find the server a tool belongs to.
              const toolServerName =
                toolCall.serverName || parsedTool.serverName
              const toolServer = configuredServers.find(
                (candidate) =>
                  candidate.name === toolServerName ||
                  candidate.name.replace(/\s+/g, "_") === toolServerName
              )

              const approval = await waitForMcpToolApproval({
                signal,
                toolCallId: toolCall.id,
                toolName: parsedTool.displayName,
                serverName: toolCall.serverName || parsedTool.serverName,
                args: toolCall.args,
                canAlwaysAllow: Boolean(toolServer)
              })

              if (approval.approved && approval.alwaysAllow) {
                await rememberToolExecutionMode(
                  toolServer,
                  parsedTool.displayName,
                  "allow"
                )
              }

              if (!approval.approved) {
                const rejectionReason = approval.reason?.trim()
                throw new Error(
                  rejectionReason?.length
                    ? `Tool execution denied by user: ${rejectionReason}`
                    : `Tool execution denied by user for "${parsedTool.displayName}".`
                )
              }

              if (privateFetchUrl) {
                approvedPrivateFetchUrls.add(privateFetchUrl)
              }
            }
          }

          const result = await tool.invoke(toolCall, { signal })
          const toolMessage =
            result instanceof ToolMessage
              ? result
              : new ToolMessage({
                content: normalizeToolContent(result),
                tool_call_id: toolCall.id,
                status: "success"
              })

          toolMessages.push(toolMessage)

          const toolResultEntry = {
            role: "tool" as const,
            content: normalizeToolContent(toolMessage.content),
            messageKind: "tool_result" as const,
            toolCallId: toolMessage.tool_call_id || toolCall.id,
            toolName: parsedTool.displayName,
            toolServerName: toolCall.serverName || parsedTool.serverName,
            toolError: toolMessage.status === "error"
          }

          historyWithUser = [...historyWithUser, toolResultEntry]
          syncHistory(historyWithUser)
          syncMessages([
            ...uiMessages,
            {
              isBot: true,
              createdAt: Date.now(),
              name: selectedModel,
              message: toolResultEntry.content,
              sources: [],
              messageKind: "tool_result",
              toolCallId: toolResultEntry.toolCallId,
              toolName: toolResultEntry.toolName,
              toolServerName: toolResultEntry.toolServerName,
              toolError: toolResultEntry.toolError,
              modelImage: modelInfo?.model_avatar,
              modelName: modelInfo?.model_name || selectedModel
            }
          ])

          if (!temporaryChat && activeHistoryId) {
            pendingDbWrites.push(
              saveMessage({
                history_id: activeHistoryId,
                name: selectedModel,
                role: "tool",
                content: toolResultEntry.content,
                images: [],
                time: ++nextTimeOffset,
                message_type: "normal",
                messageKind: "tool_result",
                toolCallId: toolResultEntry.toolCallId,
                toolName: toolResultEntry.toolName,
                toolServerName: toolResultEntry.toolServerName,
                toolError: toolResultEntry.toolError
              })
            )
          }
        } catch (error) {
          const toolErrorMessage = getMcpErrorMessage(error)
          const toolResultEntry = {
            role: "tool" as const,
            content: toolErrorMessage,
            messageKind: "tool_result" as const,
            toolCallId: toolCall.id,
            toolName: parsedTool.displayName,
            toolServerName: toolCall.serverName || parsedTool.serverName,
            toolError: true
          }

          toolMessages.push(
            new ToolMessage({
              content: toolErrorMessage,
              tool_call_id: toolCall.id,
              status: "error"
            })
          )

          historyWithUser = [...historyWithUser, toolResultEntry]
          syncHistory(historyWithUser)
          syncMessages([
            ...uiMessages,
            {
              isBot: true,
              createdAt: Date.now(),
              name: selectedModel,
              message: toolErrorMessage,
              sources: [],
              messageKind: "tool_result",
              toolCallId: toolCall.id,
              toolName: parsedTool.displayName,
              toolServerName: toolCall.serverName || parsedTool.serverName,
              toolError: true,
              modelImage: modelInfo?.model_avatar,
              modelName: modelInfo?.model_name || selectedModel
            }
          ])

          if (!temporaryChat && activeHistoryId) {
            pendingDbWrites.push(
              saveMessage({
                history_id: activeHistoryId,
                name: selectedModel,
                role: "tool",
                content: toolErrorMessage,
                images: [],
                time: ++nextTimeOffset,
                message_type: "normal",
                messageKind: "tool_result",
                toolCallId: toolCall.id,
                toolName: parsedTool.displayName,
                toolServerName: toolCall.serverName || parsedTool.serverName,
                toolError: true
              })
            )
          }
        } finally {
          setActionInfo(null)
        }
      }

      await Promise.all(pendingDbWrites)

      const toolImages = toolMessages.flatMap((toolMessage) => {
        const images = (toolMessage as any)?.artifact?.images
        return Array.isArray(images) ? images : []
      })

      let visionMessages: any[] = []
      if (toolImages.length > 0) {
        try {
          const visionMessage = await humanMessageFormatter({
            content: [
              { type: "text", text: "Image(s) returned by the tool:" },
              ...toolImages.map((image: any) => ({
                type: "image_url",
                image_url: `data:${image.mimeType || "image/png"};base64,${image.data}`
              }))
            ],
            model: selectedModel,
            useOCR
          })
          visionMessages = [visionMessage]
        } catch (error) {
          visionMessages = []
        }
      }

      lcConversation = [
        ...lcConversation,
        aiMessage,
        ...toolMessages,
        ...visionMessages
      ]
      toolRounds++
      appendAssistantPlaceholder()
    }

    setIsProcessing(false)
    setStreaming(false)
    return true
  } catch (error) {
    const isAbort = isAbortLikeError(error)

    if (!turnStarted) {
      if (isAbort) {
        setIsProcessing(false)
        setStreaming(false)
        return true
      }
      throw error
    }

    // Stopped or failed (lost connection, provider error) part-way through.
    // Either way keep the screen, the history and the saved chat in step, so
    // the turn does not change or vanish on the next reload.
    if (partialAssistantText.trim()) {
      // Stopped while the answer was streaming: keep the text generated so
      // far like a finished answer, so it stays in the chat and the model
      // gets it as context for the next message.
      const stoppedText = partialAssistantText
      const reasoningTimeTaken = uiMessages.find(
        (currentMessage) => currentMessage.id === currentAssistantId
      )?.reasoning_time_taken
      const assistantHistoryEntry = {
        role: "assistant" as const,
        createdAt: Date.now(),
        content: stoppedText
      }

      updateAssistantRow((currentMessage) => ({
        ...currentMessage,
        message: stoppedText
      }))
      syncHistory([...historyWithUser, assistantHistoryEntry])

      if (!temporaryChat && activeHistoryId) {
        try {
          await saveMessage({
            history_id: activeHistoryId,
            name: selectedModel,
            role: "assistant",
            content: stoppedText,
            images: [],
            source: [],
            time: ++nextTimeOffset,
            message_type: "normal",
            reasoning_time_taken: reasoningTimeTaken
          })

          await updateChatHistoryCreatedAt(activeHistoryId)

          if (provisionalHistoryTitle) {
            generateTitleInBackground({
              historyId: activeHistoryId,
              model: selectedModel,
              history: [...historyWithUser, assistantHistoryEntry],
              provisionalTitle: provisionalHistoryTitle
            })
          }
        } catch (saveError) {
          console.error("Failed to save the stopped response:", saveError)
        }
      }
    } else if (finalAssistantText.trim()) {
      updateAssistantRow((currentMessage) => ({
        ...currentMessage,
        message: finalAssistantText
      }))
    } else {
      syncMessages(
        uiMessages.filter((currentMessage) => currentMessage.id !== currentAssistantId)
      )
      // the prompt is saved and still on screen: keep it in the history too
      if (uiHistory.length < historyWithUser.length) {
        syncHistory(historyWithUser)
      }
    }

    if (isAbort) {
      setIsProcessing(false)
      setStreaming(false)
      return true
    }

    throw error
  } finally {
    setActionInfo(null)
    await client?.close()
  }
}
