import assert from "node:assert/strict"
import { test } from "node:test"
import {
  buildSaveMessageOnError,
  buildSaveMessageOnSuccess
} from "../src/hooks/utils/save-wrappers.ts"

test("success wrapper injects the run conversation id for normal chats", async () => {
  const seen: any[] = []
  const fn = buildSaveMessageOnSuccess({
    temporaryChat: false,
    setHistoryId: () => {},
    conversationId: "run-id",
    saveSuccess: async (event) => {
      seen.push(event)
      return event.conversationId
    }
  })

  assert.equal(await fn({ historyId: null }), "run-id")
  assert.deepEqual(seen, [{ historyId: null, conversationId: "run-id" }])
})

test("success wrapper keeps an explicit event id and handles temporary chats", async () => {
  const seen: any[] = []
  let savedId = ""
  const fn = buildSaveMessageOnSuccess({
    temporaryChat: false,
    setHistoryId: (id) => {
      savedId = id
    },
    conversationId: "run-id",
    saveSuccess: async (event) => {
      seen.push(event)
      return event.conversationId
    }
  })

  assert.equal(
    await fn({ historyId: null, conversationId: "explicit" }),
    "explicit"
  )

  let tempId = ""
  const temp = buildSaveMessageOnSuccess({
    temporaryChat: true,
    setHistoryId: (id) => {
      tempId = id
    },
    conversationId: "run-id",
    saveSuccess: async () => {
      throw new Error("must not save a temporary chat")
    }
  })

  assert.equal(await temp({ historyId: null }), null)
  assert.equal(tempId, "temp")
  assert.equal(savedId, "")
  assert.equal(seen.length, 1)
})

test("error wrapper injects the run id and builds temporary history", async () => {
  const seen: any[] = []
  const fn = buildSaveMessageOnError({
    temporaryChat: false,
    history: [],
    setHistory: () => {},
    setHistoryId: () => {},
    conversationId: "run-id",
    saveError: async (event) => {
      seen.push(event)
      return event.conversationId
    }
  })

  assert.equal(await fn({ historyId: null, userMessage: "hi" }), "run-id")
  assert.equal(seen[0].conversationId, "run-id")

  let tempHistory: any[] = []
  let tempId = ""
  const temp = buildSaveMessageOnError({
    temporaryChat: true,
    history: [{ role: "assistant", content: "old" }],
    setHistory: (history) => {
      tempHistory = history
    },
    setHistoryId: (id) => {
      tempId = id
    },
    saveError: async () => {
      throw new Error("must not save a temporary chat")
    }
  })

  assert.equal(
    await temp({
      userMessage: "hi",
      botMessage: "sorry",
      image: "img",
      images: ["img"]
    }),
    null
  )
  assert.equal(tempId, "temp")
  assert.equal(tempHistory.length, 3)
  assert.equal(tempHistory[1].content, "hi")
  assert.equal(tempHistory[2].content, "sorry")
})
