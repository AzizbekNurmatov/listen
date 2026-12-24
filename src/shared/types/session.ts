import type { GeneratedAnswerRecord } from './ai'
import type { PreSessionContextDraft, SessionContextMetadata } from './context'

export type SessionStatus =
  | 'idle'
  | 'starting'
  | 'active'
  | 'paused'
  | 'ending'
  | 'completed'
  | 'error'

export type SessionMode = 'live' | 'mock' | 'manual'

export interface SessionRecord {
  id: string
  title: string
  status: SessionStatus
  mode: SessionMode
  startedAt: string
  endedAt: string | null
  durationMs: number
  retainTranscripts: boolean
  transcriptCount: number
  errorMessage: string | null
}

export interface ActiveSessionState {
  sessionId: string | null
  title: string
  status: SessionStatus
  mode: SessionMode
  startedAtEpochMs: number | null
  elapsedMs: number
  retainTranscripts: boolean
  enableMicrophone: boolean
  enableSystemAudio: boolean
  consentConfirmed: boolean
  errorMessage: string | null
}

export interface StartSessionRequest {
  title?: string
  enableMicrophone: boolean
  enableSystemAudio: boolean
  consentConfirmed: boolean
  manualOnly?: boolean
  sessionContext?: PreSessionContextDraft
}

export interface RenameSessionRequest {
  sessionId: string
  title: string
}

export interface SessionDetailResponse {
  session: SessionRecord
  transcripts: import('./transcript').TranscriptEntry[]
  answers?: GeneratedAnswerRecord[]
  contextMetadata?: SessionContextMetadata | null
}
