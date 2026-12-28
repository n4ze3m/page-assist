import assert from "node:assert/strict"
import { test } from "node:test"
import {
  clearTemporaryConversationId,
  getConversationId
} from "../src/utils/chat-session.ts"
import {
  getChatSessionToken,
  resetChatSession
} from "../src/hooks/utils/chatRun.ts"
import {
  createActiveChatCheck,
  isTemporaryChatSaving,
  resetTemporaryChatSaveLocks,
  saveTemporaryChatSession
} from "../src/hooks/utils/temporary-chat-save.ts"

const messages = [
  { message: "hi", isBot: false },
  { message: "hello", isBot: true }
]

const makeDeps = (overrides: any = {}) => {
  const calls: {
    saved: any[]
    deleted: string[]
    applied: [string, string][]
    successes: string[]
    errors: unknown[]
  } = { saved: [], deleted: [], applied: [], successes: [], errors: [] }

  return {
    calls,
    deps: {
      temporaryChat: true,
      messages,
      history: [],
      selectedModel: "test-model",
      chatMode: "normal",
      getConversationId,
      clearTemporaryConversationId,
      getChatSessionToken,
      isStillActiveChat: () => true,
      getHistoryInfo: async () => undefined,
      generateTitle: async () => "Title",
      saveHistoryWithResult: async (
        title: string,
        isRag: boolean,
        source: string,
        docId: string | undefined,
        id: string
      ) => ({ history: { id }, created: true }),
      saveMessage: async (message: any) => {
        calls.saved.push(message)
      },
      deleteByHistoryId: async (id: string) => {
        calls.deleted.push(id)
      },
      applySavedChat: (id: string, title: string) => {
        calls.applied.push([id, title])
      },
      onSuccess: (id: string) => {
        calls.successes.push(id)
      },
      onError: (error: unknown) => {
        calls.errors.push(error)
      },
      ...overrides
    }
  }
}

test("saves a temporary chat once and applies the saved id only after copying", async () => {
  resetChatSession()
  resetTemporaryChatSaveLocks()
  const tempId = getConversationId("temp")
  const { deps, calls } = makeDeps()

  assert.equal(await saveTemporaryChatSession(deps), tempId)
  assert.equal(calls.saved.length, 2)
  assert.deepEqual(calls.applied, [[tempId, "Title"]])
  assert.equal(calls.errors.length, 0)
  assert.notEqual(getConversationId("temp"), tempId)
})

test("a second concurrent save of the same temporary chat is a no-op", async () => {
  resetChatSession()
  resetTemporaryChatSaveLocks()
  const tempId = getConversationId("temp")
  let release!: () => void
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  let historyCalls = 0
  const { deps, calls } = makeDeps({
    getHistoryInfo: async () => {
      historyCalls++
      await gate
      return undefined
    }
  })

  const first = saveTemporaryChatSession(deps)
  const second = saveTemporaryChatSession(deps)

  assert.equal(isTemporaryChatSaving(tempId), true)
  assert.equal(await second, undefined)
  assert.equal(historyCalls, 1)
  release()
  assert.equal(await first, tempId)
  assert.equal(isTemporaryChatSaving(tempId), false)
  assert.equal(calls.saved.length, 2)
  assert.deepEqual(calls.applied, [[tempId, "Title"]])
})

test("created=false never enters the message copy loop", async () => {
  resetChatSession()
  resetTemporaryChatSaveLocks()
  const tempId = getConversationId("temp")
  const { deps, calls } = makeDeps({
    saveHistoryWithResult: async (
      _title: string,
      _isRag: boolean,
      _source: string,
      _docId: string | undefined,
      id: string
    ) => ({ history: { id }, created: false })
  })

  assert.equal(await saveTemporaryChatSession(deps), undefined)
  assert.equal(calls.saved.length, 0)
  assert.equal(calls.applied.length, 0)
  assert.equal(calls.deleted.length, 0)
  assert.equal(calls.errors.length, 1)
  assert.equal(getConversationId("temp"), tempId)
})

test("does not create history when the user starts a new chat during title generation", async () => {
  resetChatSession()
  resetTemporaryChatSaveLocks()
  let saveCalls = 0
  const { deps, calls } = makeDeps({
    generateTitle: async () => {
      resetChatSession()
      return "Title"
    },
    saveHistoryWithResult: async () => {
      saveCalls++
      return { history: { id: "unused" }, created: true }
    }
  })

  assert.equal(await saveTemporaryChatSession(deps), undefined)
  assert.equal(saveCalls, 0)
  assert.equal(calls.saved.length, 0)
  assert.equal(calls.applied.length, 0)
})

test("rolls back a newly-created history when message copying fails", async () => {
  resetChatSession()
  resetTemporaryChatSaveLocks()
  const tempId = getConversationId("temp")
  let saveAttempts = 0
  const { deps, calls } = makeDeps({
    saveMessage: async () => {
      saveAttempts++
      if (saveAttempts === 2) throw new Error("boom")
    }
  })

  assert.equal(await saveTemporaryChatSession(deps), undefined)
  assert.deepEqual(calls.deleted, [tempId])
  assert.equal(calls.applied.length, 0)
  assert.equal(calls.errors.length, 1)
})

test("does not bind the saved chat to a new chat started during message copying", async () => {
  resetChatSession()
  resetTemporaryChatSaveLocks()
  const tempId = getConversationId("temp")
  let messageSaves = 0
  const { deps, calls } = makeDeps({
    saveMessage: async () => {
      messageSaves++
      resetChatSession()
    }
  })

  assert.equal(await saveTemporaryChatSession(deps), undefined)
  assert.equal(calls.applied.length, 0)
  assert.equal(messageSaves, 2)
  assert.deepEqual(calls.deleted, [tempId])
})

test("does not apply or create history when another chat becomes active without a session reset", async () => {
  resetChatSession()
  resetTemporaryChatSaveLocks()
  let active = true
  let saveCalls = 0
  const { deps, calls } = makeDeps({
    isStillActiveChat: () => active,
    generateTitle: async () => {
      active = false
      return "Title"
    },
    saveHistoryWithResult: async () => {
      saveCalls++
      return { history: { id: "unused" }, created: true }
    }
  })

  assert.equal(await saveTemporaryChatSession(deps), undefined)
  assert.equal(saveCalls, 0)
  assert.equal(calls.applied.length, 0)
  assert.equal(calls.saved.length, 0)
})

test("rolls back when another chat becomes active during history creation", async () => {
  resetChatSession()
  resetTemporaryChatSaveLocks()
  const tempId = getConversationId("temp")
  let active = true
  const { deps, calls } = makeDeps({
    isStillActiveChat: () => active,
    saveHistoryWithResult: async (
      _title: string,
      _isRag: boolean,
      _source: string,
      _docId: string | undefined,
      id: string
    ) => {
      active = false
      return { history: { id }, created: true }
    }
  })

  assert.equal(await saveTemporaryChatSession(deps), undefined)
  assert.deepEqual(calls.deleted, [tempId])
  assert.equal(calls.applied.length, 0)
  assert.equal(calls.saved.length, 0)
  assert.equal(calls.errors.length, 0)
})

test("rolls back when another chat becomes active during message copying", async () => {
  resetChatSession()
  resetTemporaryChatSaveLocks()
  const tempId = getConversationId("temp")
  let active = true
  let messageSaves = 0
  const { deps, calls } = makeDeps({
    isStillActiveChat: () => active,
    saveMessage: async () => {
      messageSaves++
      if (messageSaves === 1) active = false
    }
  })

  assert.equal(await saveTemporaryChatSession(deps), undefined)
  assert.deepEqual(calls.deleted, [tempId])
  assert.equal(calls.applied.length, 0)
  assert.equal(calls.errors.length, 0)
})

test("single-flight lock survives fresh component/deps instances", async () => {
  resetChatSession()
  resetTemporaryChatSaveLocks()
  const tempId = getConversationId("temp")
  let release!: () => void
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  let historyCalls = 0
  const makeGatedDeps = () =>
    makeDeps({
      getHistoryInfo: async () => {
        historyCalls++
        await gate
        return undefined
      }
    }).deps

  const first = saveTemporaryChatSession(makeGatedDeps())
  const second = saveTemporaryChatSession(makeGatedDeps())

  assert.equal(await second, undefined)
  assert.equal(historyCalls, 1)
  release()
  assert.equal(await first, tempId)
})

test("rotates away from a temporary id that already has a history row", async () => {
  resetChatSession()
  resetTemporaryChatSaveLocks()
  const staleId = getConversationId("temp")
  let savedId = ""
  const { deps, calls } = makeDeps({
    getHistoryInfo: async (id: string) =>
      id === staleId ? { id: staleId } : undefined,
    saveHistoryWithResult: async (
      _title: string,
      _isRag: boolean,
      _source: string,
      _docId: string | undefined,
      id: string
    ) => {
      savedId = id
      return { history: { id }, created: true }
    }
  })

  const result = await saveTemporaryChatSession(deps)
  assert.equal(result, savedId)
  assert.notEqual(result, staleId)
  assert.deepEqual(calls.applied, [[savedId, "Title"]])
})

test("active-chat check covers the temporary namespace and saved-chat switches", () => {
  const state: { temporaryChat: boolean; historyId: string | null } = {
    temporaryChat: true,
    historyId: null
  }

  const tempCheck = createActiveChatCheck(null, () => state)
  assert.equal(tempCheck(), true)
  state.historyId = "temp"
  assert.equal(tempCheck(), true)
  state.historyId = "chat-1"
  assert.equal(tempCheck(), false)
  state.historyId = null
  state.temporaryChat = false
  assert.equal(tempCheck(), false)

  const savedCheck = createActiveChatCheck("chat-1", () => state)
  state.temporaryChat = true
  state.historyId = "chat-1"
  assert.equal(savedCheck(), true)
  state.historyId = "chat-2"
  assert.equal(savedCheck(), false)
  state.historyId = "chat-1"
  state.temporaryChat = false
  assert.equal(savedCheck(), false)
})
