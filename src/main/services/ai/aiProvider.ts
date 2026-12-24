import type {
  AiConnectionTestResult,
  AiErrorCode,
  AiNormalizedError,
  AiProviderId,
  AssembledPrompt
} from '@shared/types/ai'
import type { AnswerLengthPreset } from '@shared/types/context'

export interface StreamAnswerInput {
  model: string
  prompt: AssembledPrompt
  answerLength: AnswerLengthPreset
  questionText: string
  hasResume: boolean
  hasJobDescription: boolean
  liveContextCount: number
  signal: AbortSignal
  onDelta: (delta: string) => void
}

export interface StreamAnswerResult {
  text: string
}

export interface AiAnswerProvider {
  readonly id: AiProviderId
  readonly isMock: boolean
  streamAnswer(input: StreamAnswerInput): Promise<StreamAnswerResult>
  testConnection(model: string): Promise<AiConnectionTestResult>
}

export class AiProviderError extends Error {
  public readonly normalized: AiNormalizedError

  constructor(normalized: AiNormalizedError) {
    super(normalized.message)
    this.name = 'AiProviderError'
    this.normalized = normalized
  }
}

export function isAbortError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false
  const err = error as { name?: string; message?: string; code?: string }
  if (err.name === 'AbortError' || err.name === 'APIUserAbortError') return true
  if (err.code === 'ABORT_ERR') return true
  if (typeof err.message === 'string' && /aborted|cancelled|canceled/i.test(err.message)) {
    return true
  }
  return false
}

function sanitizeErrorMessage(raw: string): string {
  // Never leak Bearer tokens or OpenAI-style API keys in normalized error messages.
  return raw
    .replace(/sk-[A-Za-z0-9_-]{8,}/g, '[redacted-key]')
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [redacted]')
    .trim()
}

export function normalizeAiError(error: unknown): AiNormalizedError {
  if (error instanceof AiProviderError) {
    return error.normalized
  }

  if (isAbortError(error)) {
    return {
      code: 'cancelled',
      message: 'Generation was stopped.',
      retryable: true
    }
  }

  const err = (error ?? {}) as {
    status?: number
    statusCode?: number
    code?: string
    name?: string
    message?: string
  }

  const status = typeof err.status === 'number' ? err.status : err.statusCode
  const rawMessage = sanitizeErrorMessage(
    typeof err.message === 'string' && err.message.length > 0
      ? err.message
      : 'Unexpected AI provider error.'
  )

  if (status === 401 || err.code === 'invalid_api_key') {
    return {
      code: 'unauthorized',
      message: 'Invalid OpenAI API key. Double-check your key in Settings → AI Generation.',
      retryable: false,
      statusCode: 401
    }
  }

  if (status === 403) {
    return {
      code: 'forbidden',
      message:
        'Your OpenAI API key does not have permission to access this model or project resource.',
      retryable: false,
      statusCode: 403
    }
  }

  if (status === 404 || err.code === 'model_not_found') {
    return {
      code: 'model_unavailable',
      message:
        'The selected model is unavailable for this OpenAI account. Choose another model in Settings → AI Generation.',
      retryable: false,
      statusCode: 404
    }
  }

  if (status === 429 || err.code === 'rate_limit_exceeded') {
    return {
      code: 'rate_limited',
      message:
        'OpenAI rate limit or quota exceeded. Wait briefly or verify billing/usage limits.',
      retryable: true,
      statusCode: 429
    }
  }

  if (
    status === 400 &&
    /context length|maximum context|too many tokens|token limit/i.test(rawMessage)
  ) {
    return {
      code: 'context_too_large',
      message:
        'The assembled context exceeded the selected model token limit. Disable unused documents or shorten notes.',
      retryable: false,
      statusCode: 400
    }
  }

  if (
    err.name === 'APIConnectionTimeoutError' ||
    err.name === 'TimeoutError' ||
    /timed?\s*out/i.test(rawMessage)
  ) {
    return {
      code: 'timeout',
      message: 'The request to OpenAI timed out. Check your connection and try again.',
      retryable: true
    }
  }

  if (
    err.name === 'APIConnectionError' ||
    err.code === 'ENOTFOUND' ||
    err.code === 'ECONNRESET' ||
    err.code === 'ECONNREFUSED' ||
    err.code === 'ETIMEDOUT' ||
    /fetch failed|network|connection error/i.test(rawMessage)
  ) {
    return {
      code: 'network_error',
      message: 'Unable to reach OpenAI. Verify your internet connection and try again.',
      retryable: true
    }
  }

  if (status && status >= 500) {
    return {
      code: 'provider_error',
      message: 'OpenAI experienced a temporary server error. Please try again shortly.',
      retryable: true,
      statusCode: status
    }
  }

  const fallbackCode: AiErrorCode = status ? 'provider_error' : 'unknown'
  return {
    code: fallbackCode,
    message: rawMessage,
    retryable: status ? status >= 500 : false,
    statusCode: status
  }
}
