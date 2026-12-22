import type { AudioSource, SourceTranscriptionStatus } from '@shared/types/transcript'
import type { DeepgramIncomingMessage } from './deepgramStream'

interface MockStep {
  delayMs: number
  source: AudioSource
  message: DeepgramIncomingMessage
}

const MOCK_SCRIPT: MockStep[] = [
  {
    delayMs: 500,
    source: 'system',
    message: {
      type: 'Results',
      start: 0.5,
      duration: 1.0,
      is_final: false,
      speech_final: false,
      channel: { alternatives: [{ transcript: 'Thanks for joining today. Can you' }] }
    }
  },
  {
    delayMs: 700,
    source: 'system',
    message: {
      type: 'Results',
      start: 0.5,
      duration: 2.1,
      is_final: false,
      speech_final: false,
      channel: {
        alternatives: [{ transcript: 'Thanks for joining today. Can you walk me through a recent' }]
      }
    }
  },
  {
    delayMs: 800,
    source: 'system',
    message: {
      type: 'Results',
      start: 0.5,
      duration: 3.1,
      is_final: true,
      speech_final: false,
      channel: {
        alternatives: [
          {
            transcript: 'Thanks for joining today. Can you walk me through a recent technical challenge you solved?'
          }
        ]
      }
    }
  },
  {
    delayMs: 450,
    source: 'system',
    message: {
      type: 'UtteranceEnd',
      last_word_end: 3.6
    }
  },
  {
    delayMs: 900,
    source: 'microphone',
    message: {
      type: 'Results',
      start: 4.5,
      duration: 1.2,
      is_final: false,
      speech_final: false,
      channel: { alternatives: [{ transcript: 'Sure, recently I built a' }] }
    }
  },
  {
    delayMs: 800,
    source: 'microphone',
    message: {
      type: 'Results',
      start: 4.5,
      duration: 2.6,
      is_final: true,
      speech_final: true,
      channel: {
        alternatives: [
          {
            transcript: 'Sure, recently I built a local-first Electron app with dual-source audio streaming.'
          }
        ]
      }
    }
  },
  {
    delayMs: 900,
    source: 'system',
    message: {
      type: 'Results',
      start: 7.8,
      duration: 2.0,
      is_final: true,
      speech_final: true,
      channel: {
        alternatives: [
          {
            transcript: 'Nice! How did you keep microphone and system audio independent?'
          }
        ]
      }
    }
  },
  {
    delayMs: 800,
    source: 'microphone',
    message: {
      type: 'Results',
      start: 10.2,
      duration: 1.4,
      is_final: false,
      speech_final: false,
      channel: { alternatives: [{ transcript: 'Each source has its own AudioContext and' }] }
    }
  },
  {
    delayMs: 900,
    source: 'microphone',
    message: {
      type: 'Results',
      start: 10.2,
      duration: 2.9,
      is_final: true,
      speech_final: true,
      channel: {
        alternatives: [
          {
            transcript:
              'Each source has its own AudioContext, AudioWorklet resampler, and dedicated WebSocket stream.'
          }
        ]
      }
    }
  }
]

export interface MockTranscriptionProviderOptions {
  enableMicrophone: boolean
  enableSystemAudio: boolean
  getElapsedMs: () => number
  onMessage: (source: AudioSource, message: DeepgramIncomingMessage, anchorOffsetMs: number) => void
  onStatusChange: (status: SourceTranscriptionStatus) => void
}

/**
 * Clearly-labeled local fixture provider simulating interleaved dual-source
 * transcription events (interim -> update -> final -> utterance end) without requiring
 * a Deepgram API key or network access.
 */
export class MockTranscriptionProvider {
  private readonly options: MockTranscriptionProviderOptions
  private timer: ReturnType<typeof setTimeout> | null = null
  private stepIndex = 0
  private running = false
  private anchorOffsetMs = 0

  constructor(options: MockTranscriptionProviderOptions) {
    this.options = options
  }

  start(resetCursor = true): void {
    this.stop()
    if (resetCursor) {
      this.stepIndex = 0
    }
    this.running = true
    this.anchorOffsetMs = this.options.getElapsedMs()

    if (this.options.enableMicrophone) {
      this.emitConnected('microphone')
    }
    if (this.options.enableSystemAudio) {
      this.emitConnected('system')
    }

    this.scheduleNext()
  }

  stop(): void {
    this.running = false
    if (this.timer) {
      clearTimeout(this.timer)
      this.timer = null
    }
    this.emitDisconnected('microphone')
    this.emitDisconnected('system')
  }

  private scheduleNext(): void {
    if (!this.running) return
    if (this.stepIndex >= MOCK_SCRIPT.length) {
      // Loop back gently with pause if the user keeps the mock session open.
      this.stepIndex = 0
      this.anchorOffsetMs = this.options.getElapsedMs()
    }

    const step = MOCK_SCRIPT[this.stepIndex]
    this.timer = setTimeout(() => {
      this.timer = null
      if (!this.running) return
      this.stepIndex++

      const enabled =
        step.source === 'microphone'
          ? this.options.enableMicrophone
          : this.options.enableSystemAudio

      if (enabled) {
        this.options.onMessage(step.source, step.message, this.anchorOffsetMs)
      }
      this.scheduleNext()
    }, step.delayMs)
  }

  private emitConnected(source: AudioSource): void {
    this.options.onStatusChange({
      source,
      state: 'connected',
      reconnectAttempt: 0,
      maxReconnectAttempts: 0,
      error: null,
      errorCode: null,
      isMock: true,
      lastEventAt: new Date().toISOString()
    })
  }

  private emitDisconnected(source: AudioSource): void {
    this.options.onStatusChange({
      source,
      state: 'disconnected',
      reconnectAttempt: 0,
      maxReconnectAttempts: 0,
      error: null,
      errorCode: null,
      isMock: true,
      lastEventAt: null
    })
  }
}
