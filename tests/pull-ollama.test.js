import { afterEach, expect, mock, spyOn, test } from "bun:test"

const titles = []
mock.module("@/services/app", () => ({
  getCustomOllamaHeaders: async () => ({})
}))
mock.module("@/utils/action", () => ({
  setBadgeBackgroundColor: () => {},
  setBadgeText: () => {},
  setTitle: ({ title }) => titles.push(title)
}))
mock.module("@plasmohq/storage", () => ({
  Storage: class {
    get = async () => undefined
    set = async () => {}
  }
}))
const { streamDownload } = await import("../src/utils/pull-ollama.ts")

afterEach(() => mock.restore())

async function pull(chunks, init) {
  titles.length = 0
  const body = new ReadableStream({
    start(controller) {
      for (const chunk of chunks) {
        controller.enqueue(new TextEncoder().encode(chunk))
      }
      controller.close()
    }
  })
  spyOn(globalThis, "fetch").mockResolvedValue(new Response(body, init))
  await streamDownload("http://127.0.0.1:11434", "llama3")
  return titles
}

test("reports a download that ends with an error as failed", async () => {
  const titles = await pull([
    '{"status":"pulling manifest"}\n',
    '{"error":"pull model manifest: file does not exist"}\n'
  ])

  expect(titles.at(-1)).toBe("Model pull failed")
})

test("reports a rejected request as failed", async () => {
  const titles = await pull(['{"error":"invalid model name"}'], { status: 400 })

  expect(titles.at(-1)).toBe("Model pull failed")
})

test("reads every status when lines and network chunks don't line up", async () => {
  const titles = await pull([
    '{"status":"pulling manifest"}\n{"status":"verifying ',
    'sha256 digest"}\n{"status":"success"}\n'
  ])

  expect(titles).toEqual([
    "pulling manifest",
    "verifying sha256 digest",
    "success",
    "Model pulled successfully"
  ])
})
