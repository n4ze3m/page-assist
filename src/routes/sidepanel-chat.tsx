import { useStoreMessage } from "@/store"
import {
  formatToChatHistory,
  formatToMessage,
  getRecentChatFromCopilot,
  getPromptById
} from "@/db/dexie/helpers"
import useBackgroundMessage from "@/hooks/useBackgroundMessage"
import { useMigration } from "@/hooks/useMigration"
import { useSmartScroll } from "@/hooks/useSmartScroll"
import {
  useChatShortcuts,
  useSidebarShortcuts,
  useChatModeShortcuts
} from "@/hooks/keyboard/useKeyboardShortcuts"
import { copilotResumeLastChat } from "@/services/app"
import { Storage } from "@plasmohq/storage"
import { useStorage } from "@plasmohq/storage/hook"
import { notification } from "antd"
import { ChevronDown } from "lucide-react"
import React from "react"
import { useTranslation } from "react-i18next"
import { SidePanelBody } from "~/components/Sidepanel/Chat/body"
import { SidepanelForm } from "~/components/Sidepanel/Chat/form"
import { SidepanelHeader } from "~/components/Sidepanel/Chat/header"
import { useMessage } from "~/hooks/useMessage"
import { useStoreChatModelSettings } from "@/store/model"

const SidepanelChat = () => {
  const drop = React.useRef<HTMLDivElement>(null)
  const [dropedFile, setDropedFile] = React.useState<File | undefined>()
  const [sidebarOpen, setSidebarOpen] = React.useState(false)
  const { t } = useTranslation(["playground"])
  const [dropState, setDropState] = React.useState<
    "idle" | "dragging" | "error"
  >("idle")

  const [defaultCopilotPrompt] = useStorage("defaultCopilotPrompt", undefined)
  const [hideChatScrollbar] = useStorage("hideChatScrollbar", false)

  useMigration()
  const {
    streaming,
    onSubmit,
    messages,
    setHistory,
    setHistoryId,
    historyId,
    setMessages,
    selectedModel,
    defaultChatWithWebsite,
    chatMode,
    setChatMode,
    temporaryChat,
    setTemporaryChat,
    sidepanelTemporaryChat,
    clearChat,
    setSelectedSystemPrompt,
    setSelectedQuickPrompt
  } = useMessage()
  const { containerRef, isAutoScrollToBottom, autoScrollToBottom } =
    useSmartScroll(messages, streaming, 100, historyId)

  const toggleSidebar = () => {
    setSidebarOpen((prev) => !prev)
  }

  const toggleChatMode = () => {
    setChatMode(chatMode === "rag" ? "normal" : "rag")
  }

  useChatShortcuts(clearChat, true)
  useSidebarShortcuts(toggleSidebar, true)
  useChatModeShortcuts(toggleChatMode, true)

  const [chatBackgroundImage] = useStorage({
    key: "chatBackgroundImage",
    instance: new Storage({
      area: "local"
    })
  })
  const bgMsg = useBackgroundMessage()

  const setRecentMessagesOnLoad = async () => {
    const isEnabled = await copilotResumeLastChat()
    if (!isEnabled) {
      return
    }
    if (messages.length === 0) {
      const recentChat = await getRecentChatFromCopilot()
      // a prompt sent while the last chat was loading wins over the restore
      const isStreaming = useStoreMessage.getState().streaming
      if (recentChat && !isStreaming) {
        setHistoryId(recentChat.history.id)
        setHistory(formatToChatHistory(recentChat.messages))
        setMessages(formatToMessage(recentChat.messages))
      }
    }
  }

  React.useEffect(() => {
    if (!drop.current) {
      return
    }
    const handleDragOver = (e: DragEvent) => {
      e.preventDefault()
      e.stopPropagation()
    }

    const handleDrop = (e: DragEvent) => {
      e.preventDefault()
      e.stopPropagation()

      setDropState("idle")

      const files = Array.from(e.dataTransfer?.files || [])

      const isImage = files.every((file) => file.type.startsWith("image/"))

      if (!isImage) {
        setDropState("error")
        return
      }

      const newFiles = Array.from(e.dataTransfer?.files || []).slice(0, 1)
      if (newFiles.length > 0) {
        setDropedFile(newFiles[0])
      }
    }

    const handleDragEnter = (e: DragEvent) => {
      e.preventDefault()
      e.stopPropagation()
      setDropState("dragging")
    }

    const handleDragLeave = (e: DragEvent) => {
      e.preventDefault()
      e.stopPropagation()
      setDropState("idle")
    }

    drop.current.addEventListener("dragover", handleDragOver)
    drop.current.addEventListener("drop", handleDrop)
    drop.current.addEventListener("dragenter", handleDragEnter)
    drop.current.addEventListener("dragleave", handleDragLeave)

    return () => {
      if (drop.current) {
        drop.current.removeEventListener("dragover", handleDragOver)
        drop.current.removeEventListener("drop", handleDrop)
        drop.current.removeEventListener("dragenter", handleDragEnter)
        drop.current.removeEventListener("dragleave", handleDragLeave)
      }
    }
  }, [])

  React.useEffect(() => {
    const loadDefaultPrompt = async () => {
      if (defaultCopilotPrompt && messages.length === 0) {
        try {
          const prompt = await getPromptById(defaultCopilotPrompt)
          console.log("Loaded default copilot prompt:", prompt)
          if (prompt.is_system) {
            setSelectedSystemPrompt(prompt.id)
          } else {
            setSelectedSystemPrompt(undefined)
            setSelectedQuickPrompt(prompt!.content)
          }
        } catch (error) {
          console.error("Failed to load default prompt:", error)
        }
      }
    }

    loadDefaultPrompt()
  }, [defaultCopilotPrompt])

  React.useEffect(() => {
    setRecentMessagesOnLoad()
  }, [])

  React.useEffect(() => {
    if (defaultChatWithWebsite) {
      setChatMode("rag")
    }
    if (sidepanelTemporaryChat) {
      setTemporaryChat(true)
    }
  }, [defaultChatWithWebsite, sidepanelTemporaryChat])

React.useEffect(() => {
  if (bgMsg && !streaming) {
    if (selectedModel) {
      if (bgMsg.type === "auto_submit_default_prompt") {
        const submitDefaultPrompt = async () => {
          if (!defaultCopilotPrompt) {
            notification.warning({
              message: "No default prompt configured"
            })
            return
          }

          try {
            const prompt = await getPromptById(defaultCopilotPrompt)

            if (prompt.is_system) {
              notification.warning({
                message: "Selected default prompt is a system prompt"
              })
              return
            }

            if (!prompt.content) {
              notification.warning({
                message: "Default prompt has no content"
              })
              return
            }

            onSubmit({
              message: prompt.content,
              image: ""
            })
          } catch (error) {
            console.error(
              "Failed to submit default copilot prompt:",
              error
            )

            notification.error({
              message: "Failed to load default prompt"
            })
          }
        }

        submitDefaultPrompt()
      } else if (bgMsg.type === "yt_summarize") {
        onSubmit({
          message: bgMsg.text,
          image: "",
          chatType: "youtube"
        })
      } else {
        onSubmit({
          message: bgMsg.text,
          messageType: bgMsg.type,
          image: ""
        })
      }
    } else {
      notification.error({
        message: t("formError.noModel")
      })
    }
  }
}, [bgMsg])

  return (
    <div className="flex h-full w-full">
      <main className="relative h-dvh w-full">
        <div className="relative z-20 w-full">
          <SidepanelHeader
            sidebarOpen={sidebarOpen}
            setSidebarOpen={setSidebarOpen}
          />
        </div>
        <div
          ref={drop}
          className={`relative flex h-full flex-col items-center ${
            dropState === "dragging" ? "bg-gray-100 dark:bg-gray-800" : ""
          } bg-white dark:bg-[#1a1a1a]`}
          style={
            chatBackgroundImage
              ? {
                  backgroundImage: `url(${chatBackgroundImage})`,
                  backgroundSize: "cover",
                  backgroundPosition: "center",
                  backgroundRepeat: "no-repeat"
                }
              : {}
          }>
          {/* Background overlay for opacity effect */}
          {chatBackgroundImage && (
            <div
              className="absolute inset-0 bg-white dark:bg-[#1a1a1a]"
              style={{ opacity: 0.9, pointerEvents: "none" }}
            />
          )}

          <div
            ref={containerRef}
            className={`${hideChatScrollbar ? "no-scrollbar" : "custom-scrollbar"} flex h-full w-full flex-col items-center overflow-x-hidden overflow-y-auto px-5 relative z-10`}>
            <SidePanelBody />
          </div>

          <div className="absolute bottom-0 w-full z-10">
            {!isAutoScrollToBottom && (
              <div className="fixed bottom-32 z-20 left-0 right-0 flex justify-center pointer-events-none">
                <button
                  onClick={() => autoScrollToBottom()}
                  className="bg-gray-50 shadow border border-gray-200 dark:border-none dark:bg-white/20 p-1.5 rounded-full pointer-events-auto hover:bg-gray-100 dark:hover:bg-white/30 transition-colors">
                  <ChevronDown className="size-4 text-gray-600 dark:text-gray-300" />
                </button>
              </div>
            )}
            <SidepanelForm dropedFile={dropedFile} />
          </div>
        </div>
      </main>
    </div>
  )
}

export default SidepanelChat
