import {
  getLastChatHistory,
  saveHistory,
  saveMessage,
  updateMessage,
  updateLastUsedModel as setLastUsedChatModel,
  updateLastUsedPrompt as setLastUsedChatSystemPrompt,
  updateChatHistoryCreatedAt
} from "@/db/dexie/helpers"
import { ChatDocuments } from "@/models/ChatTypes"
import { generateTitleInBackground } from "@/services/title"
import { resolveHistorySaveId } from "@/utils/chat-session"
import { ChatHistory } from "@/store/option"
import { updatePageTitle } from "@/utils/update-page-title"

export const saveMessageOnError = async ({
  e,
  history,
  setHistory,
  image,
  images,
  userMessage,
  botMessage,
  historyId: rawHistoryId,
  conversationId,
  selectedModel,
  setHistoryId,
  isRegenerating,
  message_source = "web-ui",
  message_type,
  prompt_content,
  prompt_id,
  isContinue,
  documents = []
}: {
  e: any
  setHistory: (history: ChatHistory) => void
  history: ChatHistory
  userMessage: string
  image: string
  images?: string[]
  botMessage: string
  historyId: string | null
  conversationId?: string | null
  selectedModel: string
  setHistoryId: (historyId: string) => void
  isRegenerating: boolean
  message_source?: "copilot" | "web-ui"
  message_type?: string
  prompt_id?: string
  prompt_content?: string
  isContinue?: boolean
  documents?: ChatDocuments
}) => {
  // Use images array if available, otherwise wrap single image
  const imagesToSave = images && images.length > 0 ? images : (image ? [image] : [])
  const historyId = rawHistoryId === "temp" ? null : rawHistoryId
  const effectiveConversationId = resolveHistorySaveId(conversationId, historyId)

  const isAbort =
    e?.name === "AbortError" ||
    e?.message === "AbortError" ||
    e?.name?.includes("AbortError") ||
    e?.message?.includes("AbortError")

  // The prompt and whatever was generated are already on screen, so they are
  // saved for every kind of failure (stopped by the user, lost connection,
  // provider error). Otherwise the screen and the saved chat drift apart and
  // the turn disappears on the next reload. Only a stop counts as handled:
  // for anything else null is returned so the caller still reports the error.
  if (isContinue) {
    // continuing rewrites the last response, it does not add a new turn
    const nextHistory = [...history]
    if (nextHistory.length > 0) {
      nextHistory[nextHistory.length - 1] = {
        ...nextHistory[nextHistory.length - 1],
        content: botMessage
      }
    }
    setHistory(nextHistory)
  } else {
    setHistory([
      ...history,
      {
        role: "user",
        createdAt: Date.now(),
        content: userMessage,
        image,
        images
      },
      {
        role: "assistant",
        createdAt: Date.now(),
        content: botMessage
      }
    ])
  }

  if (historyId) {
    if (!isRegenerating && !isContinue) {
      await saveMessage({
        history_id: historyId,
        name: selectedModel,
        role: "user",
        content: userMessage,
        images: imagesToSave,
        time: 1,
        message_type,
        documents
      })
    }

    if (isContinue) {
      console.log("Saving Last Message")
      const lastMessage = await getLastChatHistory(historyId)
      await updateMessage(historyId, lastMessage.id, botMessage)
    } else {
      await saveMessage({
        history_id: historyId,
        name: selectedModel,
        role: "assistant",
        content: botMessage,
        images: [],
        source: [],
        time: 2,
        message_type
      })
    }
    await setLastUsedChatModel(historyId, selectedModel)
    if (prompt_id || prompt_content) {
      await setLastUsedChatSystemPrompt(historyId, {
        prompt_content,
        prompt_id
      })
    }

    return isAbort ? historyId : null
  } else {
    const newHistoryId = await saveHistory(
      userMessage,
      false,
      message_source,
      undefined,
      effectiveConversationId
    )
    updatePageTitle(newHistoryId.title)
    if (!isRegenerating) {
      await saveMessage({
        history_id: newHistoryId.id,
        name: selectedModel,
        role: "user",
        content: userMessage,
        images: imagesToSave,
        time: 1,
        message_type,
        documents
      })
    }

    await saveMessage({
      history_id: newHistoryId.id,
      name: selectedModel,
      role: "assistant",
      content: botMessage,
      images: [],
      source: [],
      time: 2,
      message_type
    })
    setHistoryId(newHistoryId.id)
    await setLastUsedChatModel(newHistoryId.id, selectedModel)
    if (prompt_id || prompt_content) {
      await setLastUsedChatSystemPrompt(newHistoryId.id, {
        prompt_content,
        prompt_id
      })
    }

    // after a failed request the model is unlikely to answer a title
    // request either, so the prompt stays as the title
    if (isAbort) {
      generateTitleInBackground({
        historyId: newHistoryId.id,
        model: selectedModel,
        history: [
          ...history,
          {
            role: "user",
            content: userMessage,
            image,
            images
          },
          {
            role: "assistant",
            content: botMessage
          }
        ],
        provisionalTitle: newHistoryId.title
      })
    }

    return isAbort ? newHistoryId.id : null
  }
}

export const saveMessageOnSuccess = async ({
  historyId: rawHistoryId,
  conversationId,
  setHistoryId,
  isRegenerate,
  selectedModel,
  message,
  image,
  images,
  fullText,
  source,
  message_source = "web-ui",
  message_type,
  generationInfo,
  prompt_id,
  prompt_content,
  reasoning_time_taken = 0,
  isContinue,
  documents = []
}: {
  historyId: string | null
  conversationId?: string | null
  setHistoryId: (historyId: string) => void
  isRegenerate: boolean
  selectedModel: string | null
  message: string
  image: string
  images?: string[]
  fullText: string
  source: any[]
  message_source?: "copilot" | "web-ui"
  message_type?: string
  generationInfo?: any
  prompt_id?: string
  prompt_content?: string
  reasoning_time_taken?: number
  isContinue?: boolean
  documents?: ChatDocuments
}) => {
  // Use images array if available, otherwise wrap single image
  const imagesToSave = images && images.length > 0 ? images : (image ? [image] : [])
  const historyId = rawHistoryId === "temp" ? null : rawHistoryId
  const effectiveConversationId = resolveHistorySaveId(conversationId, historyId)
  if (historyId) {
    if (!isRegenerate && !isContinue) {
      await saveMessage({
        history_id: historyId,
        name: selectedModel,
        role: "user",
        content: message,
        images: imagesToSave,
        time: 1,
        message_type,
        generationInfo,
        reasoning_time_taken,
        documents
      })
    }

    if (isContinue) {
      console.log("Saving Last Message")
      const lastMessage = await getLastChatHistory(historyId)
      console.log("lastMessage", lastMessage)
      await updateMessage(historyId, lastMessage.id, fullText)
    } else {
      await saveMessage(
        {
          history_id: historyId,
          name: selectedModel,
          role: "assistant",
          content: fullText,
          images: [],
          source,
          time: 2,
          message_type,
          generationInfo,
          reasoning_time_taken
        }
        // historyId,
        // selectedModel!,
        // "assistant",
        // fullText,
        // [],
        // source,
        // 2,
        // message_type,
        // generationInfo,
        // reasoning_time_taken
      )
    }

    await setLastUsedChatModel(historyId, selectedModel!)
    if (prompt_id || prompt_content) {
      await setLastUsedChatSystemPrompt(historyId, {
        prompt_content,
        prompt_id
      })
    }

    await updateChatHistoryCreatedAt(historyId)

    return historyId
  } else {
    const newHistoryId = await saveHistory(
      message,
      false,
      message_source,
      undefined,
      effectiveConversationId
    )
    updatePageTitle(newHistoryId.title)

    await saveMessage(
      {
        history_id: newHistoryId.id,
        name: selectedModel,
        role: "user",
        content: message,
        images: imagesToSave,
        time: 1,
        message_type,
        generationInfo,
        reasoning_time_taken,
        documents
      }
      // newHistoryId.id,
      // selectedModel,
      // "user",
      // message,
      // [image],
      // [],
      // 1,
      // message_type,
      // generationInfo,
      // reasoning_time_taken
    )

    await saveMessage(
      {
        history_id: newHistoryId.id,
        name: selectedModel,
        role: "assistant",
        content: fullText,
        images: [],
        source,
        time: 2,
        message_type,
        generationInfo,
        reasoning_time_taken
      }
      // newHistoryId.id,
      // selectedModel!,
      // "assistant",
      // fullText,
      // [],
      // source,
      // 2,
      // message_type,
      // generationInfo,
      // reasoning_time_taken
    )
    setHistoryId(newHistoryId.id)
    await setLastUsedChatModel(newHistoryId.id, selectedModel!)
    if (prompt_id || prompt_content) {
      await setLastUsedChatSystemPrompt(newHistoryId.id, {
        prompt_content,
        prompt_id
      })
    }

    generateTitleInBackground({
      historyId: newHistoryId.id,
      model: selectedModel!,
      history: [
        {
          role: "user",
          content: message,
          image,
          images
        },
        {
          role: "assistant",
          content: fullText
        }
      ],
      provisionalTitle: newHistoryId.title
    })

    return newHistoryId.id
  }
}
