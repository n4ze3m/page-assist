import assert from "node:assert/strict"
import { test } from "node:test"
import {
  clearTemporaryConversationId,
  getConversationId,
  resetConversationSession
} from "../src/utils/chat-session.ts"
import { buildOpenCodeAwareHeaders } from "../src/utils/opencode.ts"

test("reuses one generated id for a new normal chat until the chat session resets", () => {
  resetConversationSession()
  const first = getConversationId(null)
  assert.match(first, /^pa_/)
  assert.equal(getConversationId(null), first)
})

test("temporary chats have their own stable id, separate from a normal pending id", () => {
  resetConversationSession()
  const normal = getConversationId(null)
  const temp = getConversationId("temp")
  assert.match(temp, /^pa_/)
  assert.notEqual(temp, normal)
  assert.equal(getConversationId("temp"), temp)
})

test("clearing a temporary chat id allocates a fresh one next time", () => {
  resetConversationSession()
  const temp = getConversationId("temp")
  clearTemporaryConversationId()
  const next = getConversationId("temp")
  assert.notEqual(next, temp)
})

test("uses the saved history id for subsequent messages in the chat", () => {
  resetConversationSession()
  assert.equal(getConversationId("chat-123"), "chat-123")
})

test("a new chat session gets a different id", () => {
  resetConversationSession()
  const first = getConversationId(null)
  resetConversationSession()
  const second = getConversationId(null)
  assert.notEqual(first, second)
})

test("an in-flight run keeps its captured id after a new-chat reset", () => {
  resetConversationSession()
  const runA = getConversationId(null)
  resetConversationSession()
  const chatB = getConversationId(null)

  assert.notEqual(runA, chatB)
  const header = buildOpenCodeAwareHeaders({
    provider: "opencode-go",
    baseUrl: "https://opencode.ai/zen/go/v1",
    conversationId: runA
  })
  assert.equal(header["x-opencode-session"], runA)
})
