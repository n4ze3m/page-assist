import assert from "node:assert/strict"
import { fileURLToPath } from "node:url"
import { afterEach, beforeEach, mock, test } from "bun:test"

// Module mocks must not replace Page Assist imports in sibling test files.
if (process.env.PAGE_ASSIST_CONTEXT_FIXTURE !== "1") {
  test("Context.dev fixtures in a separate Bun process", () => {
    const child = Bun.spawnSync([
      process.execPath, "test", fileURLToPath(import.meta.url)
    ], { env: { ...process.env, PAGE_ASSIST_CONTEXT_FIXTURE: "1" } })
    const output = child.stderr.toString() + child.stdout.toString()
    assert.equal(child.exitCode, 0, output)
    assert.match(output, /[1-9]\d* pass/)
    console.log(output.trim())
  }, 15_000)
} else {
  await registerFixtures()
}

async function registerFixtures() {
  const local = {}
  const sync = {}
  const fixtureKey = "offline-fixture-not-a-key"
  const offlineFetch = () => Promise.reject(new Error("Unexpected network request"))
  const calls = []

  mock.module("@plasmohq/storage", () => ({
    Storage: class {
      constructor({ area = "sync" } = {}) {
        this.values = area === "local" ? local : sync
      }

      async get(key) {
        return this.values[key]
      }

      async set(key, value) {
        this.values[key] = value
      }
    }
  }))

  mock.module("../src/services/ollama.ts", () => ({
    getWebSearchPrompt: async () => "{search_results}"
  }))
  mock.module("../src/loader/html.ts", () => ({
    PageAssistHtmlLoader: class {
      constructor() {
        assert.fail("The Context.dev provider must not load result pages")
      }
    }
  }))
  mock.module("../src/web/website/index.ts", () => ({
    getWebsiteFromQuery: () => ({ hasUrl: false }),
    processSingleWebsite: offlineFetch
  }))
  for (const [module, method] of [
    ["google", "webGoogleSearch"],
    ["duckduckgo", "webDuckDuckGoSearch"],
    ["sogou", "webSogouSearch"],
    ["brave", "webBraveSearch"],
    ["searxng", "searxngSearch"],
    ["brave-api", "braveAPISearch"],
    ["tavily-api", "tavilyAPISearch"],
    ["baidu", "webBaiduSearch"],
    ["bing", "webBingSearch"],
    ["stract", "stractSearch"],
    ["startpage", "startpageSearch"],
    ["exa", "exaAPISearch"],
    ["firecrawl", "firecrawlAPISearch"],
    ["ollama", "ollamaAPISearch"],
    ["kagi-api", "kagiAPISearch"],
    ["perplexity-api", "perplexityAPISearch"],
    ["serply-api", "serplyAPISearch"],
    ["sofya-api", "sofyaAPISearch"]
  ]) {
    mock.module(`../src/web/search-engines/${module}.ts`, () => ({
      [method]: async () => {
        if (module !== "duckduckgo") assert.fail(`Unexpected provider: ${module}`)
        return [{ url: "https://example.org/", content: "Default fixture result" }]
      }
    }))
  }

  // These modules have no role in a local-settings export.
  for (const [path, names] of Object.entries({
    "db/index": ["importChatHistory", "importPrompts"],
    "db/dexie/helpers": [
      "exportChatHistory", "exportMcpServers", "exportModels", "exportNicknames",
      "exportOAIConfigs", "exportPrompts", "exportSessionFiles", "exportUserSettings",
      "generateID", "getAllWebshares", "getProjectFolders", "importChatHistoryV2",
      "importMcpServersV2", "importModelsV2", "importNicknamesV2", "importOAIConfigsV2",
      "importProjectFoldersV2", "importPromptsV2", "importSessionFilesV2",
      "importUserSettingsV2", "importWebsharesV2"
    ],
    "db/dexie/knowledge": ["exportKnowledge", "importKnowledgeV2"],
    "db/dexie/memory": ["exportMemories", "importMemoriesV2"],
    "db/dexie/modelState": ["exportModelStates", "importModelStatesV2"],
    "db/dexie/providerState": ["exportProviderStates", "importProviderStatesV2"],
    "db/dexie/vector": ["exportVectors", "importVectorsV2"],
    "db/knowledge": ["importKnowledge"],
    "db/vector": ["importVectors"]
  })) {
    mock.module(`../src/${path}.ts`, () =>
      Object.fromEntries(names.map((name) => [name, offlineFetch])))
  }
  mock.module("../src/db/dexie/schema.ts", () => ({
    db: { transaction: async (_mode, _tables, run) => run() }
  }))
  mock.module("../src/services/app.ts", () => ({
    getStorageSyncEnabled: async () => true
  }))

  const { searchWebForAgent } = await import("../src/web/web.ts")
  const { contextDevAPISearch } = await import("../src/web/search-engines/context-dev.ts")
  const { getSearchSettings, setSearchSettings } = await import("../src/services/search.ts")
  const { exportPageAssistData, importPageAssistDataFromObject } =
    await import("../src/libs/export-import.ts")
  const originalFetch = globalThis.fetch
  const originalTimeout = AbortSignal.timeout

  beforeEach(() => {
    for (const area of [local, sync]) {
      for (const key of Object.keys(area)) delete area[key]
    }
    calls.length = 0
    globalThis.fetch = offlineFetch
  })

  afterEach(() => {
    globalThis.fetch = originalFetch
    AbortSignal.timeout = originalTimeout
  })

  const configure = async (overrides = {}) => {
    await setSearchSettings({
      ...(await getSearchSettings()),
      searchProvider: "context-dev",
      contextDevApiKey: `  ${fixtureKey}  `,
      ...overrides
    })
  }

  const fixtureResponse = (data, status = 200) => {
    globalThis.fetch = async (url, options) => {
      calls.push({ url, options })
      return Response.json(data, { status })
    }
  }

  test("unset provider uses DuckDuckGo without calling Context.dev", async () => {
    assert.equal((await getSearchSettings()).searchProvider, "duckduckgo")
    assert.equal((await getSearchSettings()).defaultInternetSearchOn, false)
    assert.equal((await searchWebForAgent("fixture")).results[0].content, "Default fixture result")
  })

  test("saved opt-in uses the fixed endpoint and returns ranked citations", async () => {
    await configure()
    assert.equal((await getSearchSettings()).contextDevApiKey, fixtureKey)
    assert.equal(local.contextDevApiKey, fixtureKey)
    assert.equal(sync.contextDevApiKey, undefined)
    fixtureResponse({ results: [
      null,
      { url: "javascript:void(0)", description: "skip" },
      { url: "https://user:password@example.org/", description: "skip" },
      { url: "https://example.com/first", description: "First fixture" },
      { url: "https://example.com/second", description: null, title: "Second fixture" },
      { url: "https://example.com/third", description: "Over the user limit" }
    ] })

    assert.deepEqual(await searchWebForAgent("fixture query"), {
      answer: null,
      results: [
        { url: "https://example.com/first", content: "First fixture", hostname: "example.com" },
        { url: "https://example.com/second", content: "Second fixture", hostname: "example.com" }
      ]
    })
    assert.equal(calls.length, 1)
    const [{ url, options }] = calls
    assert.equal(url, "https://api.context.dev/v1/search")
    assert.equal(options.method, "POST")
    assert.equal(options.redirect, "error")
    assert.equal(options.credentials, "omit")
    assert.ok(options.signal instanceof AbortSignal)
    assert.equal(options.headers.Authorization, `Bearer ${fixtureKey}`)
    assert.deepEqual(JSON.parse(options.body), { query: "fixture query", limit: 2 })
  })

  test("deep mode returns snippets without loading result URLs", async () => {
    await configure({ isSimpleInternetSearch: false, blockedDomainList: ["blocked.example"] })
    fixtureResponse({ results: [
      { url: "http://127.0.0.1/fixture", description: "Local URL fixture" },
      { url: "https://blocked.example/result", description: "Blocked fixture" }
    ] })

    assert.deepEqual((await searchWebForAgent("fixture")).results, [{
      url: "http://127.0.0.1/fixture",
      content: "Local URL fixture",
      hostname: "127.0.0.1"
    }])
    assert.deepEqual(calls.map(({ url }) => url), ["https://api.context.dev/v1/search"])
  })

  test("invalid or blank trimmed keys cannot activate the provider", async () => {
    for (const contextDevApiKey of [" ", "invalid key", "invalid\nkey"]) {
      await assert.rejects(configure({ contextDevApiKey }), /valid Context.dev API key/)
    }
    assert.equal((await getSearchSettings()).searchProvider, "duckduckgo")
    assert.equal(local.contextDevApiKey, undefined)
    await configure()
    await setSearchSettings({
      ...(await getSearchSettings()),
      searchProvider: "duckduckgo",
      contextDevApiKey: "invalid key"
    })
    assert.equal(local.contextDevApiKey, fixtureKey)
  })

  test("missing key and out-of-range query fail before transport", async () => {
    await assert.rejects(contextDevAPISearch("fixture"), /valid Context.dev API key/)
    await configure()
    await assert.rejects(contextDevAPISearch(" "), /1 to 500 characters/)
    await assert.rejects(contextDevAPISearch("🪴".repeat(501)), /1 to 500 characters/)
    fixtureResponse({ results: [] })
    assert.deepEqual(await contextDevAPISearch("🪴".repeat(500)), [])
    assert.equal(calls.length, 1)
  })

  for (const status of [401, 429]) {
    test(`HTTP ${status} does not expose the upstream body or retry`, async () => {
      await configure()
      fixtureResponse({ message: fixtureKey }, status)
      await assert.rejects(contextDevAPISearch("fixture"), {
        message: `Context.dev search failed (HTTP ${status})`
      })
      assert.equal(calls.length, 1)
    })
  }

  test("timeout and transport errors use fixed messages without raw details", async () => {
    await configure()
    const timeoutSignal = AbortSignal.abort()
    let timeoutDuration
    let receivedSignal
    AbortSignal.timeout = (ms) => {
      timeoutDuration = ms
      return timeoutSignal
    }
    globalThis.fetch = (_url, { signal }) => {
      receivedSignal = signal
      return Promise.reject(new Error(fixtureKey))
    }
    await assert.rejects(contextDevAPISearch("fixture"), { message: "Context.dev search timed out" })
    assert.equal(timeoutDuration, 20_000)
    assert.equal(receivedSignal, timeoutSignal)
    assert.equal(receivedSignal.aborted, true)

    AbortSignal.timeout = originalTimeout
    globalThis.fetch = () => Promise.reject(new Error(fixtureKey))
    await assert.rejects(contextDevAPISearch("fixture"), { message: "Context.dev search request failed" })
  })

  test("invalid responses are rejected without leaking raw details", async () => {
    await configure()
    fixtureResponse({ results: fixtureKey })
    await assert.rejects(contextDevAPISearch("fixture"), { message: "Invalid Context.dev search response" })
    globalThis.fetch = async () => new Response(fixtureKey)
    await assert.rejects(contextDevAPISearch("fixture"), { message: "Invalid Context.dev search response" })
  })

  test("settings backups exclude the credential and imports keep the saved key", async () => {
    await configure()
    local.unrelated = "retained"
    const key = "contextDevApiKey"
    const browser = globalThis.browser
    const document = globalThis.document
    const createObjectURL = URL.createObjectURL
    const revokeObjectURL = URL.revokeObjectURL
    let exported
    try {
      sync[key] = "legacy-sync-fixture"
      globalThis.browser = {
        storage: {
          local: {
            get: async () => ({ ...local }),
            set: async (data) => Object.assign(local, data)
          },
          sync: {
            get: async () => ({ ...sync }),
            set: async (data) => Object.assign(sync, data)
          }
        }
      }
      globalThis.document = { createElement: () => ({ click: () => {} }) }
      URL.createObjectURL = (blob) => { exported = blob; return "blob:fixture" }
      URL.revokeObjectURL = () => {}
      await exportPageAssistData(["storageLocal", "storageSync"])
      const backup = await exported.text()
      assert.ok(!backup.includes(fixtureKey))
      assert.ok(!backup.includes("legacy-sync-fixture"))
      assert.deepEqual(JSON.parse(backup).storageLocal.unrelated, "retained")
      assert.equal(local[key], fixtureKey)

      await importPageAssistDataFromObject({
        storageLocal: { [key]: "replacement-fixture", unrelated: "updated" },
        storageSync: { [key]: "replacement-fixture", unrelated: "synced" }
      }, ["storageLocal", "storageSync"])
      assert.equal(local[key], fixtureKey)
      assert.equal(local.unrelated, "updated")
      assert.equal(sync[key], "legacy-sync-fixture")
      assert.equal(sync.unrelated, "synced")
    } finally {
      globalThis.browser = browser
      globalThis.document = document
      URL.createObjectURL = createObjectURL
      URL.revokeObjectURL = revokeObjectURL
    }
  })
}
