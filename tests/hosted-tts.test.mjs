import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { test } from "node:test"
import { fileURLToPath } from "node:url"
import vm from "node:vm"

const ts = createRequire(import.meta.url)("typescript")
const source = (name) =>
  fileURLToPath(new URL(`../src/${name}`, import.meta.url))
const sourcePath = source("hooks/useTTS.tsx")

// Execute the hook source while replacing only browser, React, and provider
// boundaries. This exercises its actual chunk loop without real API calls.
function load(filename, imports, globals = {}) {
  const js = ts.transpileModule(
    readFileSync(filename, "utf8").replaceAll(
      "import.meta.env.BROWSER",
      '"chrome"'
    ),
    {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022
      }
    }
  ).outputText
  const module = { exports: {} }
  vm.runInNewContext(
    js,
    {
      module,
      exports: module.exports,
      require: (k) => {
        if (Object.hasOwn(imports, k)) return imports[k]
        throw Error("Unexpected import: " + k)
      },
      ...globals
    },
    { filename }
  )
  return module.exports
}
const ttsUtils = load(source("utils/tts.ts"), {})
const markdown = load(source("utils/markdown-to-text.ts"), {})
const helperPath = source("utils/audio-playback.ts")
const noop = () => {}
const tick = () => new Promise((resolve) => setImmediate(resolve))
const sentence1 =
  "This is a sufficiently long first sentence so that the second chunk is fetched separately."
const sentence2 =
  "This sentence goes into another separate audio clip for the subsequent iteration."
function setup({ kind, provider }) {
  const audios = [],
    generated = [],
    errors = [],
    revoked = []
  const state = [],
    refs = []
  let i = 0,
    j = 0
  let unmount
  class Audio {
    constructor(url) {
      this.url = url
      audios.push(this)
    }
    play() {
      if (kind === "reject") {
        const p = Promise.reject(Error("play rejected"))
        p.catch(noop)
        return p
      }
      return Promise.resolve()
    }
    pause() {
      this.onpause?.()
    }
  }
  const response = new ArrayBuffer(2)
  let resolveFirst
  const deferredFirst = new Promise((resolve) => (resolveFirst = resolve))
  function generate(text) {
    generated.push(text)
    return kind === "pending" && generated.length === 1
      ? deferredFirst
      : Promise.resolve(response)
  }
  const hook = load(
    sourcePath,
    {
      react: {
        useEffect: (run) => {
          unmount ??= run()
        },
        useState: (initial) => {
          const a = i++
          if (!(a in state)) state[a] = initial
          return [state[a], (v) => (state[a] = v)]
        },
        useRef: (initial) => ((refs[j] ??= { current: initial }), refs[j++])
      },
      antd: {
        notification: { error: (error) => errors.push(error), info: noop }
      },
      "@/services/tts": {
        getVoice: async () => "mock",
        getTTSProvider: async () => provider,
        getRemoveReasoningTagTTS: async () => false,
        getRemoveEmojisTTS: async () => false,
        getSpeechPlaybackSpeed: async () => 1.25,
        isSSMLEnabled: async () => false,
        getElevenLabsApiKey: async () => "mock",
        getElevenLabsModel: async () => "mock",
        getElevenLabsVoiceId: async () => "mock"
      },
      "@/utils/markdown-to-ssml": {},
      "@/services/elevenlabs": { generateSpeech: (_, text) => generate(text) },
      "@/utils/tts": ttsUtils,
      "@/libs/reasoning": {},
      "@/utils/markdown-to-text": markdown,
      "@/services/openai-tts": {
        generateOpenAITTS: ({ text }) => generate(text)
      },
      "@/services/mistral-tts": {
        generateMistralTTS: ({ text }) => generate(text)
      },
      "@/services/tiny-voca": {},
      "@/utils/audio-playback": load(helperPath, {})
    },
    {
      Audio,
      Blob,
      console,
      chrome: { tts: { stop: noop } },
      URL: {
        createObjectURL: () => "mock:" + audios.length,
        revokeObjectURL: (u) => revoked.push(u)
      }
    }
  )
  return {
    render: () => {
      i = 0
      j = 0
      return hook.useTTS()
    },
    audios,
    generated,
    errors,
    revoked,
    resolveFirst: () => resolveFirst(response),
    unmount: () => unmount()
  }
}

for (const provider of ["openai", "mistral", "elevenlabs"]) {
  test(
    provider + " playback rejection settles and reports error",
    { timeout: 1000 },
    async () => {
      const s = setup({ kind: "reject", provider })
      const run = s.render().speak({ utterance: sentence1 })
      await run
      assert.equal(s.render().isSpeaking, false)
      assert.equal(s.errors.length, 1)
      assert.deepEqual(s.revoked, ["mock:0"])
    }
  )
  test(
    provider + " stop releases current clip without playing the prefetched one",
    { timeout: 1000 },
    async () => {
      const s = setup({ kind: "stop", provider })
      const run = s.render().speak({ utterance: sentence1 + " " + sentence2 })
      await tick()
      assert.equal(s.audios.length, 1)
      assert.deepEqual(s.generated, [sentence1, sentence2])
      s.render().cancel()
      await run
      assert.equal(s.render().isSpeaking, false)
      assert.equal(s.audios.length, 1)
      assert.deepEqual(s.revoked, ["mock:0"])
      assert.equal(s.errors.length, 0)
    }
  )
}
test(
  "stopping during first provider request does not start late audio",
  { timeout: 1000 },
  async () => {
    const s = setup({ kind: "pending", provider: "openai" })
    const run = s.render().speak({ utterance: sentence1 })
    await tick()
    assert.deepEqual(s.generated, [sentence1])
    s.render().cancel()
    s.resolveFirst()
    await tick()
    assert.equal(s.audios.length, 0)
    await run
    assert.equal(s.render().isSpeaking, false)
  }
)
test(
  "unmount stops active hosted playback and releases URL",
  { timeout: 1000 },
  async () => {
    const s = setup({ kind: "stop", provider: "openai" })
    const run = s.render().speak({ utterance: sentence1 })
    await tick()
    assert.equal(s.audios.length, 1)
    s.unmount()
    await run
    assert.deepEqual(s.revoked, ["mock:0"])
  }
)
test(
  "two successful clips play in order, with configured rate and cleanup",
  { timeout: 1000 },
  async () => {
    const s = setup({ kind: "normal", provider: "openai" })
    const run = s.render().speak({ utterance: sentence1 + " " + sentence2 })
    await tick()
    assert.deepEqual(s.generated, [sentence1, sentence2])
    assert.equal(s.audios.length, 1)
    assert.equal(s.audios[0].playbackRate, 1.25)
    s.audios[0].onended()
    await tick()
    assert.equal(s.audios.length, 2)
    s.audios[1].onended()
    await run
    assert.equal(s.render().isSpeaking, false)
    assert.equal(s.errors.length, 0)
    assert.deepEqual(s.revoked, ["mock:0", "mock:1"])
  }
)

test(
  "restarting hosted playback does not let the old run reset state",
  { timeout: 1000 },
  async () => {
    const s = setup({ kind: "normal", provider: "openai" })
    const oldRun = s.render().speak({ utterance: sentence1 })
    await tick()
    const newRun = s.render().speak({ utterance: sentence2 })
    await tick()
    await oldRun
    assert.equal(s.audios.length, 2)
    assert.deepEqual(s.revoked, ["mock:0"])
    assert.equal(s.render().isSpeaking, true)
    s.audios[1].onended()
    await newRun
    assert.equal(s.render().isSpeaking, false)
    assert.deepEqual(s.revoked, ["mock:0", "mock:1"])
  }
)
