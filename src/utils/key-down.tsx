// Enter or Escape pressed while an IME (Japanese, Chinese, Korean) is composing
// only confirms or cancels the conversion. Safari reports isComposing as false
// on that Enter, but keyCode is still 229.
export const isImeComposing = (e: React.KeyboardEvent) =>
    e.nativeEvent.isComposing || e.keyCode === 229

export const handleChatInputKeyDown = ({
    e,
    sendWhenEnter,
    typing,
    isSending
}: {
    e: React.KeyboardEvent
    typing: boolean
    sendWhenEnter: boolean
    isSending: boolean
}) => {
    return import.meta.env.BROWSER === "firefox"
        ? e.key === "Enter" &&
        !e.shiftKey &&
        !e.nativeEvent.isComposing &&
        !isSending &&
        sendWhenEnter
        : !typing && e.key === "Enter" && !e.shiftKey && !isSending && sendWhenEnter
}
