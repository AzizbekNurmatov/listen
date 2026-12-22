import { create } from 'zustand'
import type {
  AudioSource,
  InterimTranscriptEntry,
  SourceTranscriptionStatus,
  TranscriptEntry,
  TranscriptEvent
} from '@shared/types/transcript'

interface TranscriptStore {
  sessionId: string | null
  entries: TranscriptEntry[]
  interims: Record<AudioSource, InterimTranscriptEntry | null>
  statuses: Record<AudioSource, SourceTranscriptionStatus>
  applyEvent: (event: TranscriptEvent) => void
  applyStatuses: (statuses: SourceTranscriptionStatus[]) => void
  loadStatuses: () => Promise<void>
  clear: () => void
}

function defaultStatus(source: AudioSource): SourceTranscriptionStatus {
  return {
    source,
    state: 'disconnected',
    reconnectAttempt: 0,
    maxReconnectAttempts: 5,
    error: null,
    errorCode: null,
    isMock: false,
    lastEventAt: null
  }
}

export const useTranscriptStore = create<TranscriptStore>((set) => ({
  sessionId: null,
  entries: [],
  interims: {
    system: null,
    microphone: null
  },
  statuses: {
    system: defaultStatus('system'),
    microphone: defaultStatus('microphone')
  },

  applyEvent: (event) => {
    set((state) => {
      switch (event.type) {
        case 'reset':
          return {
            sessionId: event.sessionId,
            entries: [],
            interims: { system: null, microphone: null }
          }

        case 'interim':
          return {
            sessionId: event.entry.sessionId,
            interims: {
              ...state.interims,
              [event.entry.source]: event.entry
            }
          }

        case 'interim_clear':
          return {
            interims: {
              ...state.interims,
              [event.source]: null
            }
          }

        case 'final': {
          const exists = state.entries.some((entry) => entry.id === event.entry.id)
          const nextEntries = exists
            ? state.entries.map((entry) => (entry.id === event.entry.id ? event.entry : entry))
            : [...state.entries, event.entry].sort((a, b) => {
                if (a.startTimeMs !== b.startTimeMs) {
                  return a.startTimeMs - b.startTimeMs
                }
                return a.createdAt.localeCompare(b.createdAt)
              })

          return {
            sessionId: event.entry.sessionId,
            entries: nextEntries,
            interims: {
              ...state.interims,
              [event.entry.source]: null
            }
          }
        }

        case 'utterance_end':
          return {
            entries: state.entries.map((entry) =>
              entry.id === event.entryId ? { ...entry, isUtteranceEnd: true } : entry
            )
          }

        default:
          return state
      }
    })
  },

  applyStatuses: (statusList) => {
    set((state) => {
      const next = { ...state.statuses }
      for (const status of statusList) {
        next[status.source] = status
      }
      return { statuses: next }
    })
  },

  loadStatuses: async () => {
    const list = await window.cue.transcription.getStatus()
    if (list.length === 0) return
    set((state) => {
      const next = { ...state.statuses }
      for (const status of list) {
        next[status.source] = status
      }
      return { statuses: next }
    })
  },

  clear: () =>
    set({
      sessionId: null,
      entries: [],
      interims: { system: null, microphone: null }
    })
}))
