import type { AnswerLengthPreset } from '../types/context'

export const AI_DEFAULTS = {
  provider: 'openai' as const,
  defaultModel: 'gpt-4.1-mini',
  connectionTestTimeoutMs: 12_000,
  requestTimeoutMs: 60_000
} as const

export interface OpenAiModelSuggestion {
  id: string
  label: string
  description: string
}

export const OPENAI_MODEL_SUGGESTIONS: readonly OpenAiModelSuggestion[] = [
  {
    id: 'gpt-4.1-mini',
    label: 'GPT-4.1 mini',
    description: 'Fast, low-latency default well-suited for live interview answers'
  },
  {
    id: 'gpt-4.1',
    label: 'GPT-4.1',
    description: 'Stronger reasoning and nuance for complex technical questions'
  },
  {
    id: 'gpt-4.1-nano',
    label: 'GPT-4.1 nano',
    description: 'Lowest latency and cost for quick concise responses'
  },
  {
    id: 'gpt-4o-mini',
    label: 'GPT-4o mini',
    description: 'Lightweight general-purpose model'
  },
  {
    id: 'gpt-4o',
    label: 'GPT-4o',
    description: 'Balanced multimodal flagship model'
  },
  {
    id: 'gpt-5-mini',
    label: 'GPT-5 mini',
    description: 'Compact GPT-5 family model'
  },
  {
    id: 'gpt-5',
    label: 'GPT-5',
    description: 'Higher-capacity GPT-5 model for deep technical depth'
  }
] as const

export interface AnswerLengthPresetMeta {
  id: AnswerLengthPreset
  label: string
  durationRange: string
  wordTarget: string
  promptGuidance: string
}

export const ANSWER_LENGTH_PRESETS: Record<AnswerLengthPreset, AnswerLengthPresetMeta> = {
  short: {
    id: 'short',
    label: 'Short',
    durationRange: '10–20s spoken',
    wordTarget: '25–55 words (2–3 sentences)',
    promptGuidance:
      'Target approximately 10–20 seconds of spoken delivery (roughly 25–55 words, usually one crisp paragraph). Give a direct, confident answer without filler. If the question is highly technical, include the single most important concept or decision clearly rather than oversimplifying inaccurately.'
  },
  standard: {
    id: 'standard',
    label: 'Standard',
    durationRange: '20–40s spoken',
    wordTarget: '60–115 words (1–2 short paragraphs)',
    promptGuidance:
      'Target approximately 20–40 seconds of spoken delivery (roughly 60–115 words, usually one or two natural paragraphs). Answer directly, support it with relevant grounded context or reasoning, and stay concise without sounding incomplete. For technical questions, include enough concrete detail to be genuinely helpful.'
  },
  detailed: {
    id: 'detailed',
    label: 'Detailed',
    durationRange: '45–90s spoken',
    wordTarget: '120–230 words (2–4 short paragraphs)',
    promptGuidance:
      'Target approximately 45–90 seconds of spoken delivery (roughly 120–230 words, usually two to four natural paragraphs). Cover the core answer, relevant architecture or engineering reasoning, tradeoffs, and specific grounded examples from the candidate background. Stay conversational and ready to read aloud.'
  }
}

export const ANSWER_LENGTH_ORDER: readonly AnswerLengthPreset[] = [
  'short',
  'standard',
  'detailed'
] as const

export const PROMPT_BUDGET = {
  maxTotalContextChars: 48_000,
  maxResumeChars: 16_000,
  maxBackgroundChars: 6_000,
  maxJobDescriptionChars: 12_000,
  maxPrepNotesChars: 6_000,
  maxLiveContextChars: 6_000,
  maxSupportingDocsChars: 10_000,
  maxTranscriptChars: 8_000,
  maxRecentTranscriptTurns: 16,
  maxInstructionsChars: 4_000
} as const
