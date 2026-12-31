import { useEffect, useRef, useState } from "react"
import { notification } from "antd"
import {
  getElevenLabsApiKey,
  getElevenLabsModel,
  getElevenLabsVoiceId,
  getRemoveReasoningTagTTS,
  getRemoveEmojisTTS,
  getTTSProvider,
  getVoice,
  getTinyVocaVoice,
  isSSMLEnabled,
  getSpeechPlaybackSpeed
} from "@/services/tts"
import { playAudioUntilStopped } from "@/utils/audio-playback"
import { markdownToSSML } from "@/utils/markdown-to-ssml"
import { generateSpeech } from "@/services/elevenlabs"
import { sanitizeEmojis, splitMessageContent } from "@/utils/tts"
import { removeReasoning } from "@/libs/reasoning"
import { markdownToText } from "@/utils/markdown-to-text"
import { generateOpenAITTS } from "@/services/openai-tts"
import { generateMistralTTS } from "@/services/mistral-tts"
import { generateTinyVocaTTS } from "@/services/tiny-voca"

export interface VoiceOptions {
  utterance: string
}

export const useTTS = () => {
  const [isSpeaking, setIsSpeaking] = useState(false)
  const [audioElement, setAudioElement] = useState<HTMLAudioElement | null>(
    null
  )
  const runRef = useRef(0)
  const audioRef = useRef<HTMLAudioElement | null>(null)
  const hosted = useRef<{
    stopVersion: number
    run: symbol | null
    audio: HTMLAudioElement | null
  }>({ stopVersion: 0, run: null, audio: null })

  const speak = async ({ utterance }: VoiceOptions) => {
    const { stopVersion } = hosted.current
    let hostedRun: symbol | undefined
    try {
      const voice = await getVoice()
      const provider = await getTTSProvider()
      const isRemoveReasoning = await getRemoveReasoningTagTTS()
      const isRemoveEmojis = await getRemoveEmojisTTS()
      const playbackSpeed = await getSpeechPlaybackSpeed()

      if (isRemoveReasoning) {
        utterance = removeReasoning(utterance)
      }
      if (isRemoveEmojis) {
        utterance = sanitizeEmojis(utterance)
      }
      const isSSML = await isSSMLEnabled()
      // Tiny Voca reads plain text, SSML tags would be spoken out loud
      if (isSSML && provider !== "tiny-voca") {
        utterance = markdownToSSML(utterance)
      } else {
        utterance = markdownToText(utterance)
      }
      if (provider === "browser") {
        if (
          import.meta.env.BROWSER === "chrome" ||
          import.meta.env.BROWSER === "edge"
        ) {
          chrome.tts.speak(utterance, {
            voiceName: voice,
            rate: playbackSpeed,
            onEvent(event) {
              if (event.type === "start") {
                setIsSpeaking(true)
              } else if (event.type === "end") {
                setIsSpeaking(false)
              }
            }
          })
        } else {
          const synthesisUtterance = new SpeechSynthesisUtterance(utterance)
          synthesisUtterance.rate = playbackSpeed
          synthesisUtterance.onstart = () => {
            setIsSpeaking(true)
          }
          synthesisUtterance.onend = () => {
            setIsSpeaking(false)
          }
          const voices = window.speechSynthesis.getVoices()
          const selectedVoice = voices.find((v) => v.name === voice)
          if (selectedVoice) {
            synthesisUtterance.voice = selectedVoice
          } else {
            window.speechSynthesis.onvoiceschanged = () => {
              const updatedVoices = window.speechSynthesis.getVoices()
              const newVoice = updatedVoices.find((v) => v.name === voice)
              if (newVoice) {
                synthesisUtterance.voice = newVoice
              }
            }
          }
          window.speechSynthesis.speak(synthesisUtterance)
        }
      } else if (
        provider === "elevenlabs" ||
        provider === "openai" ||
        provider === "mistral"
      ) {
        if (hosted.current.stopVersion !== stopVersion) return
        hostedRun = Symbol()
        hosted.current.run = hostedRun
        const previousAudio = hosted.current.audio
        hosted.current.audio = null
        previousAudio?.pause()

        let generate: (text: string) => Promise<ArrayBuffer>
        if (provider === "elevenlabs") {
          const apiKey = await getElevenLabsApiKey()
          const modelId = await getElevenLabsModel()
          const voiceId = await getElevenLabsVoiceId()
          if (!apiKey || !modelId || !voiceId) {
            throw new Error("Missing ElevenLabs configuration")
          }
          generate = (text) => generateSpeech(apiKey, text, voiceId, modelId)
        } else {
          const request =
            provider === "openai" ? generateOpenAITTS : generateMistralTTS
          generate = (text) => request({ text })
        }

        if (hosted.current.run !== hostedRun) return
        const sentences = splitMessageContent(utterance)
        let nextAudio: Promise<ArrayBuffer | null> | undefined

        for (let i = 0; i < sentences.length; i++) {
          setIsSpeaking(true)
          let data = await nextAudio
          if (hosted.current.run !== hostedRun) return
          data ??= await generate(sentences[i])
          if (hosted.current.run !== hostedRun) return

          // Attach the rejection handler immediately: playback may stop
          // before this optional prefetch is consumed.
          nextAudio =
            i + 1 < sentences.length
              ? generate(sentences[i + 1]).catch((error) => {
                  console.error(error)
                  return null
                })
              : undefined

          const blob = new Blob([data], { type: "audio/mpeg" })
          const url = URL.createObjectURL(blob)
          try {
            const audio = new Audio(url)
            audio.playbackRate = playbackSpeed
            hosted.current.audio = audio
            await playAudioUntilStopped(audio)
          } finally {
            if (hosted.current.run === hostedRun) hosted.current.audio = null
            URL.revokeObjectURL(url)
          }
          if (hosted.current.run !== hostedRun) return
        }

        setIsSpeaking(false)
      } else if (provider === "tiny-voca") {
        const voice = await getTinyVocaVoice()
        const runId = ++runRef.current
        setIsSpeaking(true)

        // sentences keep being made in the worker while the current one plays
        for await (const audioData of generateTinyVocaTTS({
          text: utterance,
          voice,
          onDownload: () =>
            notification.info({
              message: "Tiny Voca",
              description:
                "Downloading the voice model (8 MB). This only happens once."
            })
        })) {
          if (runRef.current !== runId) break

          const blob = new Blob([audioData], { type: "audio/wav" })
          const url = URL.createObjectURL(blob)
          const audio = new Audio(url)
          audio.playbackRate = playbackSpeed
          audioRef.current = audio
          setAudioElement(audio)

          await new Promise((resolve) => {
            audio.onended = resolve
            audio.onpause = resolve
            audio.onerror = resolve
            audio.play().catch(resolve)
          })

          URL.revokeObjectURL(url)
          if (runRef.current !== runId) break
        }

        if (runRef.current === runId) {
          audioRef.current = null
          setIsSpeaking(false)
          setAudioElement(null)
        }
      }
    } catch (error) {
      if (hostedRun && hosted.current.run !== hostedRun) return
      setIsSpeaking(false)
      setAudioElement(null)
      notification.error({
        message: "Error",
        description: "Something went wrong while trying to play the audio"
      })
    }
  }

  const cancel = () => {
    runRef.current++
    hosted.current.stopVersion++
    hosted.current.run = null
    const hostedAudio = hosted.current.audio
    hosted.current.audio = null
    if (hostedAudio) {
      hostedAudio.pause()
      setIsSpeaking(false)
      return
    }
    if (audioRef.current) {
      audioRef.current.pause()
      audioRef.current = null
    }

    if (audioElement) {
      audioElement.pause()
      audioElement.currentTime = 0
      setAudioElement(null)
      setIsSpeaking(false)
      return
    }

    if (
      import.meta.env.BROWSER === "chrome" ||
      import.meta.env.BROWSER === "edge"
    ) {
      chrome.tts.stop()
    } else {
      window.speechSynthesis.cancel()
    }
    setIsSpeaking(false)
  }

  useEffect(() => {
    return () => {
      cancel()
    }
  }, [])

  return {
    speak,
    cancel,
    isSpeaking
  }
}
