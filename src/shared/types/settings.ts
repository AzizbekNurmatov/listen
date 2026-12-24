import type { AnswerLengthPreset } from './context'

export type AppearanceMode = 'dark' | 'light' | 'system'

export type CredentialProvider = 'deepgram' | 'openai'

export interface AppSettings {
  language: string
  retainTranscripts: boolean
  defaultSessionNameTemplate: string
  appearance: AppearanceMode
  selectedMicrophoneId: string | null
  selectedSystemSourceId: string | null
  enableMicrophone: boolean
  enableSystemAudio: boolean
  endpointingMs: number
  mockTranscriptionMode: boolean
  defaultAnswerLength: AnswerLengthPreset
  openaiModel: string
  mockAiMode: boolean
}

export interface CredentialStatus {
  hasApiKey: boolean
  encryptionAvailable: boolean
  maskedHint: string | null
  error: string | null
}

export interface ConnectionTestResult {
  ok: boolean
  latencyMs: number | null
  message: string
  code:
    | 'ok'
    | 'missing_key'
    | 'unauthorized'
    | 'forbidden'
    | 'rate_limited'
    | 'network_error'
    | 'timeout'
    | 'unknown'
}

export interface SystemAudioSource {
  id: string
  name: string
  displayId: string
}

export interface AppRuntimeInfo {
  name: string
  version: string
  platform: string
  electronVersion: string
  nodeVersion: string
  sqliteAvailable: boolean
  databasePath: string
}
