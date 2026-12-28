import assert from "node:assert/strict"
import { test } from "node:test"
import {
  getCustomHeaders,
  mergeHeaders,
  resolveConversationId
} from "../src/utils/clean-headers.ts"
test("fills {{conversation_id}} with the active conversation id", () => {
  assert.deepEqual(
    getCustomHeaders({
      headers: [
        { key: "x-opencode-session", value: "{{conversation_id}}" }
      ],
      conversationId: "chat-123"
    }),
    { "x-opencode-session": "chat-123" }
  )
})

test("uses one generated id for every placeholder when no conversation is supplied", () => {
  const headers = getCustomHeaders({
    headers: [
      { key: "x-opencode-session", value: "{{conversation_id}}" },
      { key: "x-conversation", value: "prefix-{{conversation_id}}" }
    ]
  })

  assert.match(headers["x-opencode-session"], /^pa-/)
  assert.equal(headers["x-conversation"], `prefix-${headers["x-opencode-session"]}`)
})

test("keeps static headers unchanged", () => {
  assert.deepEqual(
    getCustomHeaders({
      headers: [{ key: "x-title", value: "Page Assist" }],
      conversationId: "chat-123"
    }),
    { "x-title": "Page Assist" }
  )
})

test("preserves the original casing of header keys", () => {
  assert.deepEqual(
    getCustomHeaders({
      headers: [{ key: "X-Custom-Header", value: "value" }],
      conversationId: "chat-123"
    }),
    { "X-Custom-Header": "value" }
  )
})

test("merges default headers with custom overrides case-insensitively", () => {
  assert.deepEqual(
    mergeHeaders(
      { Authorization: "Bearer default", "x-title": "Page Assist" },
      { authorization: "Bearer custom", "X-Title": "Custom" }
    ),
    { authorization: "Bearer custom", "X-Title": "Custom" }
  )
})

test("resolves an explicit conversation id before generating one", () => {
  assert.equal(resolveConversationId("  chat-123  "), "chat-123")
  assert.match(resolveConversationId(null), /^pa-/)
})

test("lowercases and deduplicates header keys and strips CR/LF from keys", () => {
  assert.deepEqual(
    getCustomHeaders({
      headers: [
        { key: "X-Title", value: "first" },
        { key: " x-title\r\n ", value: "second" }
      ],
      conversationId: "chat-123"
    }),
    { "x-title": "second" }
  )
})

test("trims header keys and strips CR/LF from values", () => {
  assert.deepEqual(
    getCustomHeaders({
      headers: [
        { key: " x-title ", value: "Page\r\n Assist" }
      ],
      conversationId: "chat-123"
    }),
    { "x-title": "Page Assist" }
  )
  assert.deepEqual(
    resolveConversationId("chat\r\n-123"),
    "chat-123"
  )
})
