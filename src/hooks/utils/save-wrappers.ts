import { withRunConversationId } from "../../utils/chat-session.ts"

type SaveMessageFn = (event: any) => Promise<string | null>

export const buildSaveMessageOnSuccess = ({
  temporaryChat,
  setHistoryId,
  conversationId,
  saveSuccess
}: {
  temporaryChat: boolean
  setHistoryId: (id: string) => void
  conversationId?: string | null
  saveSuccess: SaveMessageFn
}) => {
  return async (e: any): Promise<string | null> => {
    if (!temporaryChat) {
      return await saveSuccess(withRunConversationId(e, conversationId))
    }
    setHistoryId("temp")
    return null
  }
}

export const buildSaveMessageOnError = ({
  temporaryChat,
  history,
  setHistory,
  setHistoryId,
  conversationId,
  saveError
}: {
  temporaryChat: boolean
  history: any[]
  setHistory: (history: any) => void
  setHistoryId: (id: string) => void
  conversationId?: string | null
  saveError: SaveMessageFn
}) => {
  return async (e: any): Promise<string | null> => {
    if (!temporaryChat) {
      return await saveError(withRunConversationId(e, conversationId))
    }
    setHistory([
      ...history,
      {
        role: "user",
        createdAt: Date.now(),
        content: e.userMessage,
        image: e.image,
        images: e.images
      },
      {
        role: "assistant",
        createdAt: Date.now(),
        content: e.botMessage
      }
    ])
    setHistoryId("temp")
    return null
  }
}
