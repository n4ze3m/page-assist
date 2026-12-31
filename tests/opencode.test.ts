import assert from "node:assert/strict"
import { test } from "node:test"
import {
  buildOpenCodeAwareHeaders,
  isOpenCodeGoProvider,
  withOpenCodeGoSessionHeader
} from "../src/utils/opencode.ts"

test("adds x-opencode-session for the OpenCode Go provider", () => {
  assert.deepEqual(
    withOpenCodeGoSessionHeader(
      {},
      {
        provider: "opencode-go",
        baseUrl: "https://opencode.ai/zen/go/v1",
        conversationId: "chat-123"
      }
    ),
    { "x-opencode-session": "chat-123" }
  )
})

test("recognises an OpenCode Go URL configured as a custom provider", () => {
  assert.equal(
    isOpenCodeGoProvider("custom", "https://opencode.ai/zen/go/v1"),
    true
  )
  assert.deepEqual(
    withOpenCodeGoSessionHeader(
      {},
      {
        provider: "custom",
        baseUrl: "https://opencode.ai/inference/go/openai/v1",
        conversationId: "chat-123"
      }
    ),
    { "x-opencode-session": "chat-123" }
  )
})

test("does not overwrite a configured session header", () => {
  assert.deepEqual(
    withOpenCodeGoSessionHeader(
      { "X-OpenCode-Session": "manual-id" },
      {
        provider: "opencode-go",
        baseUrl: "https://opencode.ai/zen/go/v1",
        conversationId: "chat-123"
      }
    ),
    { "X-OpenCode-Session": "manual-id" }
  )
})

test("leaves OpenCode Zen and unrelated providers untouched", () => {
  assert.equal(
    isOpenCodeGoProvider("custom", "https://opencode.ai/zen/v1"),
    false
  )
  assert.equal(
    isOpenCodeGoProvider("custom", "http://opencode.ai/zen/go/v1"),
    false
  )
  assert.deepEqual(
    withOpenCodeGoSessionHeader(
      { "x-title": "Page Assist" },
      {
        provider: "custom",
        baseUrl: "https://example.com/v1",
        conversationId: "chat-123"
      }
    ),
    { "x-title": "Page Assist" }
  )
})

test("keeps one manual session header and drops blank case duplicates", () => {
  assert.deepEqual(
    withOpenCodeGoSessionHeader(
      {
        "X-OpenCode-Session": "manual-id",
        "x-opencode-session": "   "
      },
      {
        provider: "opencode-go",
        baseUrl: "https://opencode.ai/zen/go/v1",
        conversationId: "chat-123"
      }
    ),
    { "X-OpenCode-Session": "manual-id" }
  )
})

test("recognises URL variants and provider id casing", () => {
  assert.equal(
    isOpenCodeGoProvider(" OPEncode-Go ", "https://example.com/v1"),
    true
  )
  assert.equal(
    isOpenCodeGoProvider("custom", "https://OPENCODE.AI/zen/go/"),
    true
  )
  assert.equal(
    isOpenCodeGoProvider("custom", "https://opencode.ai/zen/go/v1"),
    true
  )
  assert.equal(
    isOpenCodeGoProvider(
      "custom",
      "https://opencode.ai/inference/go/openai/v1"
    ),
    true
  )
})

test("replaces a blank configured session header with the generated id", () => {
  assert.deepEqual(
    withOpenCodeGoSessionHeader(
      { " X-OpenCode-Session ": "   " },
      {
        provider: "opencode-go",
        baseUrl: "https://opencode.ai/zen/go/v1",
        conversationId: "chat-123"
      }
    ),
    { "x-opencode-session": "chat-123" }
  )
})

test("builds custom headers and the session header from one chat id", () => {
  assert.deepEqual(
    buildOpenCodeAwareHeaders({
      headers: [
        { key: "x-opencode-session", value: "{{conversation_id}}" },
        { key: "x-title", value: "Page Assist" }
      ],
      provider: "opencode-go",
      baseUrl: "https://opencode.ai/zen/go/v1",
      conversationId: "chat-123"
    }),
    { "x-opencode-session": "chat-123", "x-title": "Page Assist" }
  )
})

test("two calls in the same new-chat turn get one stable session id", async () => {
  const { getConversationId, resetConversationSession } = await import(
    "../src/utils/chat-session.ts"
  )
  resetConversationSession()
  const first = buildOpenCodeAwareHeaders({
    provider: "opencode-go",
    baseUrl: "https://opencode.ai/zen/go/v1",
    conversationId: getConversationId(null)
  })
  const second = buildOpenCodeAwareHeaders({
    provider: "opencode-go",
    baseUrl: "https://opencode.ai/zen/go/v1",
    conversationId: getConversationId(null)
  })
  assert.equal(first["x-opencode-session"], second["x-opencode-session"])
})
