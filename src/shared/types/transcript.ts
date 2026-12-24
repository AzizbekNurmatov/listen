export type AudioSource = 'system' | 'microphone'
export type SpeakerRole = 'interviewer' | 'self'

export interface TranscriptEntry {
  id: string
  sessionId: string
  source: AudioSource
  speaker: SpeakerRole
  text: string
  startTimeMs: number
  endTimeMs: number
  isFinal: boolean
  isUtteranceEnd: boolean
  createdAt: string
}

export interface InterimTranscriptEntry {
  id: string
  sessionId: string
  source: AudioSource
  speaker: SpeakerRole
  text: string
  startTimeMs: number
  endTimeMs: number
  updatedAt: string
}

export type TranscriptionConnectionState =
  | 'disconnected'
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'error'

export interface SourceTranscriptionStatus {
  source: AudioSource
  state: TranscriptionConnectionState
  reconnectAttempt: number
  maxReconnectAttempts: number
  error: string | null
  errorCode: string | null
  isMock: boolean
  lastEventAt: string | null
}

export type TranscriptEvent =
  | { type: 'interim'; entry: InterimTranscriptEntry }
  | { type: 'interim_clear'; source: AudioSource; sessionId: string }
  | { type: 'final'; entry: TranscriptEntry }
  | { type: 'utterance_end'; sessionId: string; source: AudioSource; entryId: string }
  | { type: 'reset'; sessionId: string }

export const SPEAKER_FOR_SOURCE: Record<AudioSource, SpeakerRole> = {
  system: 'interviewer',
  microphone: 'self'
}

export const SPEAKER_LABEL: Record<SpeakerRole, string> = {
  interviewer: 'Interviewer',
  self: 'You'
}

export interface TranscriptFixtureSummary {
  id: string
  label: string
  description: string
  turnCount: number
}
