import assert from "node:assert/strict"
import { test } from "node:test"
import { playAudioUntilStopped } from "../src/utils/audio-playback.ts"

const mockAudio = (play = async () => {}) => {
  const element = {
    play,
    error: null,
    onended: undefined as (() => void) | undefined,
    onpause: undefined as (() => void) | undefined,
    onerror: undefined as (() => void) | undefined
  }
  return { element, audio: element as unknown as HTMLAudioElement }
}

test("waits for a clip to finish after playback starts", async () => {
  const { audio, element } = mockAudio()
  let completed = false
  const playback = playAudioUntilStopped(audio).then(() => {
    completed = true
  })

  await Promise.resolve()
  assert.equal(completed, false)
  element.onended?.()
  await playback
  assert.equal(completed, true)
})

test("stopping playback by pausing settles even if the clip never ends", async () => {
  const { audio, element } = mockAudio()
  const playback = playAudioUntilStopped(audio)
  element.onpause?.()
  await playback
})

test("rejects if the browser refuses to start playback", async () => {
  const { audio } = mockAudio(async () => {
    throw new Error("Playback not allowed")
  })
  await assert.rejects(playAudioUntilStopped(audio), /Playback not allowed/)
})

test("rejects if the media element cannot decode the clip", async () => {
  const { audio, element } = mockAudio()
  const playback = playAudioUntilStopped(audio)
  element.onerror?.()
  await assert.rejects(playback, /Audio playback failed/)
})
