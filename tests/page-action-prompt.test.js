import { afterAll, beforeEach, expect, mock, test } from "bun:test"

mock.module("@/db/dexie/mcp", () => ({
  addMcpServer: mock(),
  getAllMcpServers: mock(),
  updateMcpServer: mock()
}))
mock.module("@/libs/mcp/remote-tools", () => ({
  inspectMcpServerTools: mock()
}))

const key = "pageActionSystemPrompt"
const syncValues = new Map()
const localValues = new Map()
const store = (values, quota = Infinity) => ({
  get: async (name) => ({ [name]: values.get(name) }),
  set: async (items) => {
    for (const [name, value] of Object.entries(items)) {
      const bytes = new TextEncoder().encode(
        name + JSON.stringify(value)
      ).length
      if (bytes > quota) throw new Error("QUOTA_BYTES_PER_ITEM quota exceeded")
    }
    for (const [name, value] of Object.entries(items)) values.set(name, value)
  }
})

// Keep the production Plasmo serializer and model Chrome's sync item quota.
const originalChrome = Object.getOwnPropertyDescriptor(globalThis, "chrome")
Object.defineProperty(globalThis, "chrome", {
  configurable: true,
  value: {
    storage: { sync: store(syncValues, 8192), local: store(localValues) }
  }
})

const {
  DEFAULT_PAGE_ACTION_SYSTEM_PROMPT,
  getPageActionSystemPrompt,
  setPageActionSystemPrompt,
  setPageActionEnabled
} = await import("../src/services/page-action")

beforeEach(() => {
  syncValues.clear()
  localValues.clear()
})
afterAll(() => {
  if (originalChrome)
    Object.defineProperty(globalThis, "chrome", originalChrome)
  else Reflect.deleteProperty(globalThis, "chrome")
})

test("saves an edited bundled prompt larger than Chrome's sync quota", async () => {
  const edited = DEFAULT_PAGE_ACTION_SYSTEM_PROMPT + "\n\nReply in 中文."
  expect(new TextEncoder().encode(edited).length).toBeGreaterThan(8192)

  await setPageActionSystemPrompt(edited)

  expect(await getPageActionSystemPrompt()).toBe(edited)
  expect(syncValues.has(key)).toBe(false)
})

test("uses the legacy sync prompt until this installation saves an override", async () => {
  syncValues.set(key, JSON.stringify("My older synced prompt"))
  expect(await getPageActionSystemPrompt()).toBe("My older synced prompt")

  await setPageActionSystemPrompt("My new local prompt")
  expect(await getPageActionSystemPrompt()).toBe("My new local prompt")
  expect(syncValues.get(key)).toBe(JSON.stringify("My older synced prompt"))
})

test("reset uses the bundled default without reviving an older synced value", async () => {
  syncValues.set(key, JSON.stringify("My older synced prompt"))
  await setPageActionSystemPrompt(DEFAULT_PAGE_ACTION_SYSTEM_PROMPT)

  expect(await getPageActionSystemPrompt()).toBe(
    DEFAULT_PAGE_ACTION_SYSTEM_PROMPT
  )
  expect(syncValues.get(key)).toBe(JSON.stringify("My older synced prompt"))
  expect(localValues.get(key)).toBe(JSON.stringify(""))
})

test("leaves the other Page Action settings in their existing storage area", async () => {
  await setPageActionEnabled(false)
  expect(syncValues.get("pageActionEnabled")).toBe(JSON.stringify(false))
  expect(localValues.has("pageActionEnabled")).toBe(false)
})
