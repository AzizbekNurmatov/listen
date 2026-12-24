import type { SpeakerRole, TranscriptFixtureSummary } from '@shared/types/transcript'

export interface TranscriptFixtureTurn {
  speaker: SpeakerRole
  text: string
  durationMs: number
  gapBeforeMs: number
}

export interface TranscriptFixture {
  id: string
  label: string
  description: string
  turns: TranscriptFixtureTurn[]
}

export const TRANSCRIPT_FIXTURES: readonly TranscriptFixture[] = [
  {
    id: 'fullstack-technical',
    label: 'Full-Stack Technical Screen',
    description: 'TypeScript, React performance, and Electron architecture questions',
    turns: [
      {
        speaker: 'interviewer',
        text: 'Thanks for joining today. Could you briefly walk me through a recent technical project you built and what made it challenging?',
        durationMs: 4200,
        gapBeforeMs: 500
      },
      {
        speaker: 'self',
        text: 'Sure. I recently worked on a local-first desktop app with Electron, React, and TypeScript that processes real-time audio and persists transcripts locally.',
        durationMs: 4600,
        gapBeforeMs: 900
      },
      {
        speaker: 'interviewer',
        text: 'That sounds interesting. How do you handle streaming updates in React without causing sluggish rendering or UI jank?',
        durationMs: 3900,
        gapBeforeMs: 800
      },
      {
        speaker: 'self',
        text: 'I keep ephemeral updates isolated in targeted state slices and avoid re-rendering unrelated panels while streaming.',
        durationMs: 3500,
        gapBeforeMs: 800
      },
      {
        speaker: 'interviewer',
        text: 'How would you design IPC security and input validation between the Electron renderer and main process when handling uploaded files and API keys?',
        durationMs: 4800,
        gapBeforeMs: 900
      }
    ]
  },
  {
    id: 'system-design',
    label: 'System Design Interview',
    description: 'Scaling webhooks, reliability, retries, and backpressure',
    turns: [
      {
        speaker: 'interviewer',
        text: 'Let us design a webhook delivery service that needs to handle bursts of fifty thousand events per minute for external customer endpoints.',
        durationMs: 4700,
        gapBeforeMs: 400
      },
      {
        speaker: 'self',
        text: 'To clarify scope, should we prioritize at-least-once delivery with retries, and do customers need strict ordering per tenant?',
        durationMs: 3800,
        gapBeforeMs: 800
      },
      {
        speaker: 'interviewer',
        text: 'Good question. At-least-once delivery is required, ordering is best-effort per event type, and slow customer endpoints should never stall other tenants.',
        durationMs: 4500,
        gapBeforeMs: 900
      }
    ]
  },
  {
    id: 'behavioral-leadership',
    label: 'Behavioral & Collaboration',
    description: 'Conflict resolution, prioritization, and ownership prompts',
    turns: [
      {
        speaker: 'interviewer',
        text: 'Tell me about a time you disagreed with a technical decision on your team. How did you handle it and what was the outcome?',
        durationMs: 4300,
        gapBeforeMs: 500
      },
      {
        speaker: 'self',
        text: 'I try to separate personal preference from concrete tradeoffs like maintenance cost, reliability, and delivery risk.',
        durationMs: 3400,
        gapBeforeMs: 700
      },
      {
        speaker: 'interviewer',
        text: 'And when you are faced with two urgent priorities at the same time with limited engineering capacity, how do you decide what ships first?',
        durationMs: 4400,
        gapBeforeMs: 800
      }
    ]
  }
] as const

export function listTranscriptFixtures(): TranscriptFixtureSummary[] {
  return TRANSCRIPT_FIXTURES.map((fixture) => ({
    id: fixture.id,
    label: fixture.label,
    description: fixture.description,
    turnCount: fixture.turns.length
  }))
}

export function getTranscriptFixtureById(fixtureId: string): TranscriptFixture | null {
  return TRANSCRIPT_FIXTURES.find((fixture) => fixture.id === fixtureId) ?? null
}
