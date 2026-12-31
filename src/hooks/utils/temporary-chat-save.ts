type MessageForSave = {
  messageKind?: string
  isBot?: boolean
  message: string
  images?: string[]
  sources?: any[]
  generationInfo?: any
  reasoning_time_taken?: number
  documents?: any
  toolCalls?: any
  toolCallId?: string
  toolName?: string
  toolServerName?: string
  toolError?: any
}

type TemporaryChatSaveDeps = {
  temporaryChat: boolean
  messages: MessageForSave[]
  history: any
  selectedModel: string
  chatMode: string
  getConversationId: (historyId?: string | null) => string
  clearTemporaryConversationId: () => void
  getChatSessionToken: () => number
  isStillActiveChat: () => boolean
  getHistoryInfo: (id: string) => Promise<any>
  generateTitle: (
    model: string,
    history: any,
    fallbackTitle: string,
    conversationId: string
  ) => Promise<string>
  saveHistoryWithResult: (
    title: string,
    isRag: boolean,
    source: "copilot" | "web-ui" | "branch",
    docId: string | undefined,
    id: string
  ) => Promise<{ history: { id: string }; created: boolean }>
  saveMessage: (message: any) => Promise<any>
  deleteByHistoryId: (id: string) => Promise<any>
  applySavedChat: (historyId: string, title: string) => void
  onSuccess?: (historyId: string) => void
  onError?: (error: unknown) => void
}

const savingTemporaryChats = new Set<string>()

export const resetTemporaryChatSaveLocks = () => {
  savingTemporaryChats.clear()
}

export const isTemporaryChatSaving = (conversationId: string) =>
  savingTemporaryChats.has(conversationId)

export const createActiveChatCheck = (
  initialHistoryId: string | null,
  getState: () => { temporaryChat: boolean; historyId: string | null }
) => {
  const isTemporaryHistoryId = (id: string | null) =>
    id === null || id === "temp"
  return () => {
    const state = getState()
    if (state.temporaryChat !== true) return false
    if (isTemporaryHistoryId(initialHistoryId)) {
      return isTemporaryHistoryId(state.historyId)
    }
    return state.historyId === initialHistoryId
  }
}

export const saveTemporaryChatSession = async ({
  temporaryChat,
  messages,
  history,
  selectedModel,
  chatMode,
  getConversationId,
  clearTemporaryConversationId,
  getChatSessionToken,
  isStillActiveChat,
  getHistoryInfo,
  generateTitle,
  saveHistoryWithResult,
  saveMessage,
  deleteByHistoryId,
  applySavedChat,
  onSuccess,
  onError
}: TemporaryChatSaveDeps): Promise<string | undefined> => {
  if (!temporaryChat || messages.length === 0) return

  const initialConversationId = getConversationId("temp")
  if (savingTemporaryChats.has(initialConversationId)) return
  savingTemporaryChats.add(initialConversationId)
  const lockedIds = [initialConversationId]
  const sessionAtStart = getChatSessionToken()
  let createdHistoryId: string | null = null
  const isActive = () =>
    getChatSessionToken() === sessionAtStart && isStillActiveChat()
  const rollbackCreatedHistory = async () => {
    if (!createdHistoryId) return
    try {
      await deleteByHistoryId(createdHistoryId)
      createdHistoryId = null
    } catch (rollbackError) {
      console.error(
        "Failed to roll back temporary chat history:",
        rollbackError
      )
    }
  }

  try {
    let conversationId = initialConversationId
    if (await getHistoryInfo(conversationId)) {
      if (!isActive()) return
      clearTemporaryConversationId()
      conversationId = getConversationId("temp")
      if (savingTemporaryChats.has(conversationId)) return
      savingTemporaryChats.add(conversationId)
      lockedIds.push(conversationId)
    }

    const firstUserMessage =
      messages.find((msg) => !msg.isBot)?.message || "Untitled Chat"
    const title = await generateTitle(
      selectedModel,
      history,
      firstUserMessage,
      conversationId
    )

    // If the user moved to a different chat while the title request was in
    // flight, do not create a history row for the abandoned temporary chat.
    if (!isActive()) return

    const { history: newHistory, created } = await saveHistoryWithResult(
      title,
      chatMode === "rag",
      "web-ui",
      undefined,
      conversationId
    )
    if (!created) {
      throw new Error("Temporary chat history already exists")
    }
    createdHistoryId = newHistory.id

    // The user can also open another chat while the history row is being
    // inserted; roll back the fresh row instead of completing a save for a
    // chat that is no longer on screen.
    if (!isActive()) {
      await rollbackCreatedHistory()
      return
    }

    let timeOffset = 0
    for (const msg of messages) {
      await saveMessage({
        history_id: newHistory.id,
        name: selectedModel,
        role:
          msg.messageKind === "tool_result"
            ? "tool"
            : msg.isBot
              ? "assistant"
              : "user",
        content: msg.message,
        images: msg.images || [],
        source: msg.sources || [],
        time: ++timeOffset,
        message_type: "normal",
        generationInfo: msg.generationInfo,
        reasoning_time_taken: msg.reasoning_time_taken || 0,
        documents: msg.documents,
        messageKind: msg.messageKind,
        toolCalls: msg.toolCalls,
        toolCallId: msg.toolCallId,
        toolName: msg.toolName,
        toolServerName: msg.toolServerName,
        toolError: msg.toolError
      })
    }

    if (!isActive()) {
      await rollbackCreatedHistory()
      return
    }

    createdHistoryId = null
    applySavedChat(newHistory.id, title)
    clearTemporaryConversationId()
    onSuccess?.(newHistory.id)
    return newHistory.id
  } catch (error) {
    await rollbackCreatedHistory()
    onError?.(error)
    return undefined
  } finally {
    for (const id of lockedIds) {
      savingTemporaryChats.delete(id)
    }
  }
}
