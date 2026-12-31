export const playAudioUntilStopped = (audio: HTMLAudioElement): Promise<void> =>
  new Promise((resolve, reject) => {
    audio.onended = () => resolve()
    audio.onpause = () => resolve()
    audio.onerror = () =>
      reject(audio.error ?? new Error("Audio playback failed"))
    audio.play().catch(reject)
  })
