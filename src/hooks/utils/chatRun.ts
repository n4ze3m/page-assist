import type { ChatHistory, Message } from "~/store/option"
import {
  getConversationId,
  resetConversationSession
} from "../../utils/chat-session.ts"

// A "run" is one submitted prompt, from send until its response is saved.
// A run keeps going after the user starts a new chat or opens another one,
// so its late state updates must not land in the chat that is now on screen.

let latestRunId = 0
let chatSession = 0

// Call when the visible chat is reset (new chat). Opening another saved chat
// is detected through the history id instead.
export const resetChatSession = () => {
  chatSession++
  resetConversationSession()
}

export const getChatSessionToken = () => chatSession

type MessagesUpdate = Message[] | ((prev: Message[]) => Message[])

export const createChatRun = ({
  getHistoryId,
  temporaryChat = false,
  setMessages,
  setHistory,
  setHistoryId,
  setIsProcessing,
  setStreaming,
  setAbortController
}: {
  getHistoryId: () => string | null
  temporaryChat?: boolean
  setMessages: (messages: MessagesUpdate) => void
  setHistory: (history: ChatHistory) => void
  setHistoryId: (id: string | null) => void
  setIsProcessing: (value: boolean) => void
  setStreaming: (value: boolean) => void
  setAbortController: (controller: AbortController | null) => void
}) => {
  const runId = ++latestRunId
  const session = chatSession
  let ownHistoryId = getHistoryId()
  const conversationId = getConversationId(
    temporaryChat ? "temp" : ownHistoryId
  )

  // No newer prompt has been submitted since this one.
  const isLatestRun = () => runId === latestRunId

  // The chat this run belongs to is still the one on screen.
  const isChatOnScreen = () =>
    isLatestRun() &&
    session === chatSession &&
    getHistoryId() === ownHistoryId

  return {
    historyId: ownHistoryId,
    conversationId,
    setMessages: (messages: MessagesUpdate) => {
      if (isChatOnScreen()) setMessages(messages)
    },
    setHistory: (history: ChatHistory) => {
      if (isChatOnScreen()) setHistory(history)
    },
    setHistoryId: (id: string | null) => {
      if (isChatOnScreen()) {
        ownHistoryId = id
        setHistoryId(id)
      }
    },
    // Loading flags and the abort controller are shared by whatever chat is
    // on screen, so only a newer run may take them over.
    setIsProcessing: (value: boolean) => {
      if (isLatestRun()) setIsProcessing(value)
    },
    setStreaming: (value: boolean) => {
      if (isLatestRun()) setStreaming(value)
    },
    setAbortController: (controller: AbortController | null) => {
      if (isLatestRun()) setAbortController(controller)
    }
  }
}
