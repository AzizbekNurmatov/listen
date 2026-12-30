import { AI_DEFAULTS } from './ai'

export const TRANSCRIPTION_DEFAULTS = {
  provider: 'deepgram',
  model: 'nova-3',
  wsBaseUrl: 'wss://api.deepgram.com/v1/listen',
  language: 'en',
  encoding: 'linear16',
  sampleRate: 16_000,
  channels: 1,
  chunkDurationMs: 100,
  chunkSamples: 1_600,
  interimResults: true,
  punctuate: true,
  smartFormat: true,
  vadEvents: true,
  defaultEndpointingMs: 400,
  minEndpointingMs: 100,
  maxEndpointingMs: 2_000,
  utteranceEndMs: 2_500,
  turnPauseThresholdMs: 2_500,
  softMaxTurnChars: 600,
  maxTurnChars: 850,
  keepAliveIntervalMs: 4_000,
  gracefulCloseTimeoutMs: 750,
  dedupeWindowMs: 750,
  maxPreOpenBufferChunks: 30,
  reconnectBackoffMs: [1_000, 2_000, 4_000, 8_000, 16_000] as readonly number[],
  connectionTestTimeoutMs: 10_000
} as const

export const SUPPORTED_LANGUAGES = [
  { value: 'en', label: 'English (General)' },
  { value: 'en-US', label: 'English (US)' },
  { value: 'en-GB', label: 'English (UK)' },
  { value: 'en-AU', label: 'English (Australia)' },
  { value: 'es', label: 'Spanish' },
  { value: 'fr', label: 'French' },
  { value: 'de', label: 'German' },
  { value: 'it', label: 'Italian' },
  { value: 'pt', label: 'Portuguese' },
  { value: 'nl', label: 'Dutch' },
  { value: 'ja', label: 'Japanese' },
  { value: 'ko', label: 'Korean' },
  { value: 'zh', label: 'Chinese' },
  { value: 'multi', label: 'Multilingual (Auto)' }
] as const

export const DEFAULT_SESSION_NAME_TEMPLATE = 'Session {date} {time}'

export const DEFAULT_APP_SETTINGS = {
  language: TRANSCRIPTION_DEFAULTS.language,
  retainTranscripts: true,
  defaultSessionNameTemplate: DEFAULT_SESSION_NAME_TEMPLATE,
  appearance: 'dark' as const,
  selectedMicrophoneId: null,
  selectedSystemSourceId: null,
  enableMicrophone: true,
  enableSystemAudio: true,
  endpointingMs: TRANSCRIPTION_DEFAULTS.defaultEndpointingMs,
  mockTranscriptionMode: false,
  defaultAnswerLength: 'standard' as const,
  openaiModel: AI_DEFAULTS.defaultModel,
  mockAiMode: false
}
