import { create } from 'zustand'
import type {
  AiNormalizedError,
  AiStreamEvent,
  GeneratedAnswerRecord
} from '@shared/types/ai'
import type { AnswerLengthPreset } from '@shared/types/context'

interface AssistantStore {
  answers: GeneratedAnswerRecord[]
  selectedAnswerId: string | null
  streamingAnswerId: string | null
  streamingText: string
  isStreaming: boolean
  selectedTranscriptEntryId: string | null
  manualQuestion: string
  answerLengthOverride: AnswerLengthPreset | null
  contextDrawerOpen: boolean
  contextDrawerTab: 'live' | 'session' | 'persistent'
  error: AiNormalizedError | null

  loadAnswers: (sessionId: string | null) => Promise<void>
  applyStreamEvent: (event: AiStreamEvent) => void
  generateFromLatestOrSelected: (
    sessionId: string | null,
    answerLength: AnswerLengthPreset
  ) => Promise<void>
  generateFromManualQuestion: (
    sessionId: string | null,
    question: string,
    answerLength: AnswerLengthPreset
  ) => Promise<void>
  cancelGeneration: () => Promise<void>
  regenerateAnswer: (answerId: string, answerLength: AnswerLengthPreset) => Promise<void>

  selectAnswer: (answerId: string | null) => void
  selectTranscriptEntry: (entryId: string | null) => void
  setManualQuestion: (text: string) => void
  setAnswerLengthOverride: (length: AnswerLengthPreset | null) => void
  setContextDrawerOpen: (open: boolean, tab?: 'live' | 'session' | 'persistent') => void
  clearError: () => void
  resetForSession: () => void
}

function upsertAnswer(
  answers: GeneratedAnswerRecord[],
  incoming: GeneratedAnswerRecord
): GeneratedAnswerRecord[] {
  const index = answers.findIndex((item) => item.id === incoming.id)
  if (index === -1) {
    return [incoming, ...answers]
  }
  const next = [...answers]
  next[index] = incoming
  return next
}

export const useAssistantStore = create<AssistantStore>((set, get) => ({
  answers: [],
  selectedAnswerId: null,
  streamingAnswerId: null,
  streamingText: '',
  isStreaming: false,
  selectedTranscriptEntryId: null,
  manualQuestion: '',
  answerLengthOverride: null,
  contextDrawerOpen: false,
  contextDrawerTab: 'live',
  error: null,

  loadAnswers: async (sessionId) => {
    try {
      const answers = await window.cue.ai.listAnswers(sessionId)
      set((state) => {
        const keepSelected =
          state.selectedAnswerId && answers.some((a) => a.id === state.selectedAnswerId)
        return {
          answers,
          selectedAnswerId: keepSelected
            ? state.selectedAnswerId
            : (answers[0]?.id ?? null)
        }
      })
    } catch {
      // Keep UI responsive even if loading history fails transiently.
    }
  },

  applyStreamEvent: (event) => {
    set((state) => {
      switch (event.type) {
        case 'started':
          return {
            answers: upsertAnswer(state.answers, event.answer),
            selectedAnswerId: event.answer.id,
            streamingAnswerId: event.answer.id,
            streamingText: '',
            isStreaming: true,
            error: null
          }

        case 'delta': {
          // Guard against stale or overlapping stream chunks.
          if (state.streamingAnswerId !== event.answerId) {
            return state
          }
          return {
            streamingText: event.text,
            answers: state.answers.map((item) =>
              item.id === event.answerId ? { ...item, answerText: event.text } : item
            )
          }
        }

        case 'completed':
          return {
            answers: upsertAnswer(state.answers, event.answer),
            selectedAnswerId: event.answer.id,
            streamingAnswerId:
              state.streamingAnswerId === event.answer.id ? null : state.streamingAnswerId,
            streamingText:
              state.streamingAnswerId === event.answer.id ? '' : state.streamingText,
            isStreaming:
              state.streamingAnswerId === event.answer.id ? false : state.isStreaming,
            error: null
          }

        case 'cancelled':
          return {
            answers: upsertAnswer(state.answers, event.answer),
            selectedAnswerId: event.answer.id,
            streamingAnswerId:
              state.streamingAnswerId === event.answer.id ? null : state.streamingAnswerId,
            streamingText:
              state.streamingAnswerId === event.answer.id ? '' : state.streamingText,
            isStreaming:
              state.streamingAnswerId === event.answer.id ? false : state.isStreaming,
            error: null
          }

        case 'error':
          return {
            answers: upsertAnswer(state.answers, event.answer),
            selectedAnswerId: event.answer.id,
            streamingAnswerId:
              state.streamingAnswerId === event.answer.id ? null : state.streamingAnswerId,
            streamingText:
              state.streamingAnswerId === event.answer.id ? '' : state.streamingText,
            isStreaming:
              state.streamingAnswerId === event.answer.id ? false : state.isStreaming,
            error: event.error
          }

        default:
          return state
      }
    })
  },

  generateFromLatestOrSelected: async (sessionId, answerLength) => {
    if (get().isStreaming) return
    set({ error: null })
    const selectedId = get().selectedTranscriptEntryId
    const response = await window.cue.ai.generate({
      sessionId,
      questionSource: selectedId ? 'selected_transcript' : 'latest_interviewer',
      selectedTranscriptEntryId: selectedId ?? undefined,
      answerLengthOverride: answerLength
    })
    if (!response.ok) {
      set({ error: response.error })
    }
  },

  generateFromManualQuestion: async (sessionId, question, answerLength) => {
    if (get().isStreaming) return
    const trimmed = question.trim()
    if (!trimmed) {
      set({
        error: {
          code: 'no_question',
          message: 'Enter a question before generating an answer.',
          retryable: false
        }
      })
      return
    }
    set({ error: null })
    const response = await window.cue.ai.generate({
      sessionId,
      questionSource: 'manual_question',
      manualQuestion: trimmed,
      answerLengthOverride: answerLength
    })
    if (response.ok) {
      set({ manualQuestion: '' })
    } else {
      set({ error: response.error })
    }
  },

  cancelGeneration: async () => {
    const activeId = get().streamingAnswerId
    if (!activeId) return
    await window.cue.ai.cancel(activeId)
  },

  regenerateAnswer: async (answerId, answerLength) => {
    if (get().isStreaming) return
    set({ error: null })
    const response = await window.cue.ai.regenerate({
      answerId,
      answerLengthOverride: answerLength
    })
    if (!response.ok) {
      set({ error: response.error })
    }
  },

  selectAnswer: (answerId) => set({ selectedAnswerId: answerId, error: null }),
  selectTranscriptEntry: (entryId) =>
    set((state) => ({
      selectedTranscriptEntryId: state.selectedTranscriptEntryId === entryId ? null : entryId
    })),
  setManualQuestion: (text) => set({ manualQuestion: text }),
  setAnswerLengthOverride: (length) => set({ answerLengthOverride: length }),
  setContextDrawerOpen: (open, tab) =>
    set((state) => ({
      contextDrawerOpen: open,
      contextDrawerTab: tab ?? state.contextDrawerTab
    })),
  clearError: () => set({ error: null }),
  resetForSession: () =>
    set({
      selectedTranscriptEntryId: null,
      answerLengthOverride: null,
      error: null
    })
}))
