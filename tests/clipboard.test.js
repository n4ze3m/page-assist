import { afterEach, expect, mock, test } from "bun:test"
import { mockAppServices } from "./support/mock-app"

const originalClipboard = Object.getOwnPropertyDescriptor(
  navigator,
  "clipboard"
)
const originalClipboardItem = Object.getOwnPropertyDescriptor(
  globalThis,
  "ClipboardItem"
)

mockAppServices()

const { copyToClipboard } = await import("../src/utils/clipboard.ts")

const installClipboard = (value) => {
  Object.defineProperty(navigator, "clipboard", { configurable: true, value })
}

afterEach(() => {
  if (originalClipboard) {
    Object.defineProperty(navigator, "clipboard", originalClipboard)
  } else {
    Reflect.deleteProperty(navigator, "clipboard")
  }
  if (originalClipboardItem) {
    Object.defineProperty(globalThis, "ClipboardItem", originalClipboardItem)
  } else {
    Reflect.deleteProperty(globalThis, "ClipboardItem")
  }
})

test("plain copy waits for the native write", async () => {
  let complete
  const writing = new Promise((resolve) => {
    complete = resolve
  })
  const writeText = mock(() => writing)
  installClipboard({ writeText })

  let completed = false
  const copied = copyToClipboard({ text: "example" }).then(() => {
    completed = true
  })
  try {
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(writeText).toHaveBeenCalledWith("example")
    expect(completed).toBe(false)
  } finally {
    complete()
    await copied
  }
  expect(completed).toBe(true)
})

test("plain copy propagates clipboard permission denial", async () => {
  const denial = new DOMException("Permission denied", "NotAllowedError")
  const rejectedWrite = Promise.reject(denial)
  // Avoid an unhandled rejection if a regressed helper discards the promise.
  rejectedWrite.catch(() => {})
  installClipboard({ writeText: mock(() => rejectedWrite) })

  await expect(copyToClipboard({ text: "example" })).rejects.toBe(denial)
})

test("formatted fallback propagates plain text write failure", async () => {
  // Stub only the browser ClipboardItem boundary, leaving Markdown conversion
  // real.
  Object.defineProperty(globalThis, "ClipboardItem", {
    configurable: true,
    value: class {
      constructor(data) {
        this.data = data
      }
    }
  })
  const denial = new DOMException("Permission denied", "NotAllowedError")
  const rejectedWrite = Promise.reject(denial)
  rejectedWrite.catch(() => {})
  const write = mock(() =>
    Promise.reject(new Error("Formatted write unsupported"))
  )
  const writeText = mock(() => rejectedWrite)
  installClipboard({ write, writeText })

  await expect(
    copyToClipboard({ text: "**example**", formatted: true })
  ).rejects.toBe(denial)
  expect(write).toHaveBeenCalledTimes(1)
  expect(writeText).toHaveBeenCalledWith("**example**")
})
