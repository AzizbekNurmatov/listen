import type { AiConnectionTestResult } from '@shared/types/ai'
import {
  AiProviderError,
  type AiAnswerProvider,
  type StreamAnswerInput,
  type StreamAnswerResult
} from './aiProvider'

export interface MockAiProviderOptions {
  chunkDelayMs?: number
}

function buildSimulatedResponse(input: StreamAnswerInput): string {
  const questionPreview = input.questionText.replace(/\s+/g, ' ').trim().slice(0, 140)
  const contextBits: string[] = []
  if (input.hasResume) contextBits.push('resume')
  if (input.hasJobDescription) contextBits.push('job description')
  if (input.liveContextCount > 0) {
    contextBits.push(`${input.liveContextCount} live note${input.liveContextCount === 1 ? '' : 's'}`)
  }
  const contextSummary =
    contextBits.length > 0 ? contextBits.join(', ') : 'no uploaded documents yet'

  if (input.answerLength === 'short') {
    return `[Mock AI — testing mode] For "${questionPreview}", I would answer directly in one crisp paragraph using my actual background, keeping it natural to read aloud. (Assembled with: ${contextSummary}.)`
  }

  if (input.answerLength === 'detailed') {
    return [
      `[Mock AI — testing mode] Regarding "${questionPreview}", I would start with a direct answer that frames the core approach clearly before walking through implementation details.`,
      `In a real OpenAI call, this response would personalize the explanation using your active context (${contextSummary}) while staying strictly faithful to facts in your background and distinguishing direct experience from transferable knowledge.`,
      `For a detailed 45 to 90 second response, I would close by covering the main tradeoffs I evaluated, how I validated reliability or performance in production, and what I would prioritize differently at larger scale.`
    ].join('\n\n')
  }

  return [
    `[Mock AI — testing mode] On "${questionPreview}", I would give a clear, conversational answer in the first person that gets straight to the point without corporate filler.`,
    `With a valid OpenAI API key configured, Cue will assemble your active context (${contextSummary}) and stream a tailored 20 to 40 second spoken answer right here.`
  ].join('\n\n')
}

function sleep(ms: number, signal: AbortSignal): Promise<void> {
  if (ms <= 0) return Promise.resolve()
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(
        new AiProviderError({
          code: 'cancelled',
          message: 'Generation was stopped.',
          retryable: true
        })
      )
      return
    }
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort)
      resolve()
    }, ms)
    const onAbort = () => {
      clearTimeout(timer)
      reject(
        new AiProviderError({
          code: 'cancelled',
          message: 'Generation was stopped.',
          retryable: true
        })
      )
    }
    signal.addEventListener('abort', onAbort, { once: true })
  })
}

export class MockAiProvider implements AiAnswerProvider {
  public readonly id = 'mock' as const
  public readonly isMock = true
  private readonly chunkDelayMs: number

  constructor(options: MockAiProviderOptions = {}) {
    this.chunkDelayMs = options.chunkDelayMs ?? 25
  }

  async streamAnswer(input: StreamAnswerInput): Promise<StreamAnswerResult> {
    const fullText = buildSimulatedResponse(input)
    const tokens = fullText.match(/\S+\s*|\n+/g) ?? [fullText]
    let accumulated = ''

    for (const token of tokens) {
      if (input.signal.aborted) {
        throw new AiProviderError({
          code: 'cancelled',
          message: 'Generation was stopped.',
          retryable: true
        })
      }
      await sleep(this.chunkDelayMs, input.signal)
      accumulated += token
      input.onDelta(token)
    }

    return { text: accumulated }
  }

  async testConnection(model: string): Promise<AiConnectionTestResult> {
    return {
      ok: true,
      provider: 'mock',
      model: model || 'mock-local-simulator',
      latencyMs: 0,
      message: 'Mock AI mode is active locally. No external OpenAI request was made.',
      code: 'ok'
    }
  }
}
