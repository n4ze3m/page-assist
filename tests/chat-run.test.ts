import assert from "node:assert/strict"
import { test } from "node:test"
import {
  createChatRun,
  resetChatSession
} from "../src/hooks/utils/chatRun.ts"
import {
  resolveHistorySaveId,
  withRunConversationId
} from "../src/utils/chat-session.ts"

const noop = () => {}

const makeRun = (
  historyId: string | null,
  temporaryChat = false
) =>
  createChatRun({
    getHistoryId: () => historyId,
    temporaryChat,
    setMessages: noop,
    setHistory: noop,
    setHistoryId: noop,
    setIsProcessing: noop,
    setStreaming: noop,
    setAbortController: noop
  })

test("a run captures one conversation id that survives a new-chat reset", () => {
  resetChatSession()
  const runA = makeRun(null)
  const idA = runA.conversationId
  assert.match(idA, /^pa_/)

  // simulate clearChat while runA is still in flight
  resetChatSession()
  const runB = makeRun(null)

  assert.notEqual(idA, runB.conversationId)
  assert.equal(runA.conversationId, idA)
  assert.equal(
    resolveHistorySaveId(runA.conversationId, null),
    runA.conversationId
  )
})

test("an existing chat uses its saved history id as the run id", () => {
  resetChatSession()
  const run = makeRun("chat-123")
  assert.equal(run.conversationId, "chat-123")
})

test("temporary runs use the temporary id without reusing a saved chat id", () => {
  resetChatSession()
  const normal = makeRun(null)
  const temp = makeRun(null, true)
  const secondTemp = makeRun("temp", true)

  assert.notEqual(temp.conversationId, normal.conversationId)
  assert.equal(secondTemp.conversationId, temp.conversationId)
  assert.equal(
    resolveHistorySaveId(temp.conversationId, "temp"),
    temp.conversationId
  )
})

test("save helpers preserve a captured id and fill a missing one", () => {
  resetChatSession()
  const captured = withRunConversationId({ historyId: null }, "run-id")
  assert.equal(captured.conversationId, "run-id")
  assert.equal(
    withRunConversationId({ conversationId: "explicit" }, "run-id")
      .conversationId,
    "explicit"
  )

  resetChatSession()
  const generated = resolveHistorySaveId(null, null)
  assert.match(generated, /^pa_/)
  assert.equal(resolveHistorySaveId(null, "chat-1"), "chat-1")
})
