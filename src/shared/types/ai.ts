import type { AnswerLengthPreset } from './context'

export type AiProviderId = 'openai' | 'mock'

export type AiErrorCode =
  | 'missing_api_key'
  | 'unauthorized'
  | 'forbidden'
  | 'model_unavailable'
  | 'rate_limited'
  | 'context_too_large'
  | 'network_error'
  | 'timeout'
  | 'cancelled'
  | 'stream_interrupted'
  | 'provider_error'
  | 'request_in_progress'
  | 'no_question'
  | 'unknown'

export interface AiNormalizedError {
  code: AiErrorCode
  message: string
  retryable: boolean
  statusCode?: number
}

export type QuestionSourceType =
  | 'latest_interviewer'
  | 'selected_transcript'
  | 'manual_question'

export type AnswerGenerationStatus =
  | 'streaming'
  | 'completed'
  | 'cancelled'
  | 'error'

export interface GenerateAnswerRequest {
  sessionId: string | null
  questionSource: QuestionSourceType
  manualQuestion?: string
  selectedTranscriptEntryId?: string
  answerLengthOverride?: AnswerLengthPreset
}

export interface RegenerateAnswerRequest {
  answerId: string
  answerLengthOverride?: AnswerLengthPreset
}

export interface GeneratedAnswerRecord {
  id: string
  sessionId: string | null
  questionText: string
  questionSource: QuestionSourceType
  sourceTranscriptEntryId: string | null
  answerText: string
  answerLength: AnswerLengthPreset
  provider: AiProviderId
  model: string
  status: AnswerGenerationStatus
  isPartial: boolean
  isMock: boolean
  errorCode: AiErrorCode | null
  errorMessage: string | null
  contextWarnings: string[]
  createdAt: string
  completedAt: string | null
}

export type AiStreamEvent =
  | { type: 'started'; answer: GeneratedAnswerRecord }
  | { type: 'delta'; answerId: string; sessionId: string | null; delta: string; text: string }
  | { type: 'completed'; answer: GeneratedAnswerRecord }
  | { type: 'cancelled'; answer: GeneratedAnswerRecord }
  | { type: 'error'; answer: GeneratedAnswerRecord; error: AiNormalizedError }

export interface AssembledPrompt {
  systemInstructions: string
  userPrompt: string
  warnings: string[]
  estimatedChars: number
  includedSections: string[]
}

export interface AiConnectionTestResult {
  ok: boolean
  provider: AiProviderId
  model: string
  latencyMs: number | null
  message: string
  code:
    | 'ok'
    | 'missing_key'
    | 'unauthorized'
    | 'forbidden'
    | 'model_unavailable'
    | 'rate_limited'
    | 'network_error'
    | 'timeout'
    | 'unknown'
}
