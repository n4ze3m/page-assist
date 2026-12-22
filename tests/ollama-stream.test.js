import { afterEach, expect, mock, spyOn, test } from "bun:test"

mock.module("@/services/app", () => ({
  getCustomOllamaHeaders: async () => ({})
}))
const { ChatOllama } = await import("../src/models/ChatOllama.ts")

afterEach(() => mock.restore())

function readChunks(...packets) {
  const ndjson = packets.map((packet) => JSON.stringify(packet) + "\n").join("")
  spyOn(globalThis, "fetch").mockResolvedValue(new Response(ndjson))
  const model = new ChatOllama({ model: "gpt-oss:20b" })
  return Array.fromAsync(model._streamResponseChunks([], {}))
}

test("keeps a web search call and stats from a single final chat packet", async () => {
  const search = {
    name: "page_assist_web_search",
    arguments: { query: "today's headlines" }
  }
  const chunks = await readChunks({
    done: true,
    message: {
      role: "assistant",
      content: "",
      tool_calls: [{ function: search }]
    },
    eval_count: 12
  })

  const calls = chunks.reduce((a, b) => a.concat(b)).message.tool_calls
  expect(calls).toHaveLength(1)
  expect(calls[0].name).toBe(search.name)
  expect(calls[0].args).toEqual(search.arguments)
  expect(chunks.at(-1).generationInfo.eval_count).toBe(12)
})

test("appends final text to prior streamed text", async () => {
  const chunks = await readChunks(
    { done: false, message: { role: "assistant", content: "hel" } },
    { done: true, message: { role: "assistant", content: "lo" } }
  )

  expect(chunks.reduce((a, b) => a.concat(b)).message.content).toBe("hello")
})

test("keeps thinking even when the final packet has no visible text", async () => {
  const chunks = await readChunks({
    done: true,
    message: { role: "assistant", content: "", thinking: "done" }
  })

  expect(chunks[0].message.additional_kwargs.reasoning_content).toBe("done")
})

test("a stats-only final packet emits just the metadata chunk", async () => {
  const chunks = await readChunks({ done: true, eval_count: 3 })

  expect(chunks).toHaveLength(1)
  expect(chunks[0].text).toBe("")
  expect(chunks[0].generationInfo.eval_count).toBe(3)
})
