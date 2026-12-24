import OpenAI from 'openai'
import { AI_DEFAULTS } from '@shared/constants/ai'
import type { AiConnectionTestResult } from '@shared/types/ai'
import {
  AiProviderError,
  normalizeAiError,
  type AiAnswerProvider,
  type StreamAnswerInput,
  type StreamAnswerResult
} from './aiProvider'

export interface OpenAiStreamEventLike {
  type: string
  delta?: string
  error?: { message?: string }
  response?: { error?: { message?: string } | null }
}

export interface OpenAiClientLike {
  responses: {
    create: (
      params: {
        model: string
        instructions: string
        input: string
        stream: true
      },
      options?: { signal?: AbortSignal }
    ) => Promise<AsyncIterable<OpenAiStreamEventLike>>
  }
  models: {
    retrieve: (model: string, options?: { signal?: AbortSignal }) => Promise<{ id: string }>
  }
}

export type OpenAiClientFactory = (apiKey: string) => OpenAiClientLike

const defaultClientFactory: OpenAiClientFactory = (apiKey) =>
  new OpenAI({
    apiKey,
    timeout: AI_DEFAULTS.requestTimeoutMs,
    maxRetries: 1
  }) as unknown as OpenAiClientLike

export class OpenAiAnswerProvider implements AiAnswerProvider {
  public readonly id = 'openai' as const
  public readonly isMock = false
  private readonly apiKey: string
  private readonly client: OpenAiClientLike

  constructor(apiKey: string, clientFactory: OpenAiClientFactory = defaultClientFactory) {
    this.apiKey = apiKey.trim()
    this.client = clientFactory(this.apiKey)
  }

  async streamAnswer(input: StreamAnswerInput): Promise<StreamAnswerResult> {
    if (!this.apiKey) {
      throw new AiProviderError({
        code: 'missing_api_key',
        message: 'OpenAI API key is not configured. Add it in Settings → AI Generation.',
        retryable: false
      })
    }

    let accumulated = ''

    try {
      const stream = await this.client.responses.create(
        {
          model: input.model,
          instructions: input.prompt.systemInstructions,
          input: input.prompt.userPrompt,
          stream: true
        },
        { signal: input.signal }
      )

      for await (const event of stream) {
        if (input.signal.aborted) {
          throw new AiProviderError({
            code: 'cancelled',
            message: 'Generation was stopped.',
            retryable: true
          })
        }

        if (event.type === 'response.output_text.delta' && typeof event.delta === 'string') {
          if (event.delta.length > 0) {
            accumulated += event.delta
            input.onDelta(event.delta)
          }
        } else if (event.type === 'response.failed') {
          const message =
            event.response?.error?.message || 'OpenAI failed while generating the response.'
          throw new AiProviderError({
            code: accumulated.length > 0 ? 'stream_interrupted' : 'provider_error',
            message,
            retryable: true
          })
        } else if (event.type === 'error') {
          const message =
            event.error?.message || 'OpenAI stream returned an unexpected error.'
          throw new AiProviderError({
            code: accumulated.length > 0 ? 'stream_interrupted' : 'provider_error',
            message,
            retryable: true
          })
        }
      }

      if (!accumulated.trim()) {
        throw new AiProviderError({
          code: 'provider_error',
          message: 'OpenAI returned an empty response. Try regenerating the answer.',
          retryable: true
        })
      }

      return { text: accumulated }
    } catch (error) {
      const normalized = normalizeAiError(error)
      if (accumulated.length > 0 && normalized.code !== 'cancelled') {
        throw new AiProviderError({
          ...normalized,
          code: normalized.code === 'unknown' ? 'stream_interrupted' : normalized.code
        })
      }
      throw new AiProviderError(normalized)
    }
  }

  async testConnection(model: string): Promise<AiConnectionTestResult> {
    if (!this.apiKey) {
      return {
        ok: false,
        provider: 'openai',
        model,
        latencyMs: null,
        message: 'No OpenAI API key is saved. Add your API key in Settings first.',
        code: 'missing_key'
      }
    }

    const startedAt = Date.now()
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), AI_DEFAULTS.connectionTestTimeoutMs)

    try {
      const retrieved = await this.client.models.retrieve(model, {
        signal: controller.signal
      })
      const latencyMs = Date.now() - startedAt
      return {
        ok: true,
        provider: 'openai',
        model: retrieved.id || model,
        latencyMs,
        message: `Connected to OpenAI. Model "${retrieved.id || model}" is accessible.`,
        code: 'ok'
      }
    } catch (error) {
      const latencyMs = Date.now() - startedAt
      const normalized = normalizeAiError(error)
      const mappedCode: AiConnectionTestResult['code'] =
        normalized.code === 'cancelled'
          ? 'timeout'
          : normalized.code === 'missing_api_key'
            ? 'missing_key'
            : normalized.code === 'unauthorized' ||
                normalized.code === 'forbidden' ||
                normalized.code === 'model_unavailable' ||
                normalized.code === 'rate_limited' ||
                normalized.code === 'network_error' ||
                normalized.code === 'timeout'
              ? normalized.code
              : 'unknown'

      return {
        ok: false,
        provider: 'openai',
        model,
        latencyMs,
        message:
          mappedCode === 'timeout'
            ? 'Connection test timed out. Check your network and try again.'
            : normalized.message,
        code: mappedCode
      }
    } finally {
      clearTimeout(timer)
    }
  }
}
