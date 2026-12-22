import { create } from 'zustand'
import type {
  ActiveSessionState,
  SessionDetailResponse,
  SessionRecord,
  StartSessionRequest
} from '@shared/types/session'

interface SessionStore {
  activeSession: ActiveSessionState
  sessions: SessionRecord[]
  selectedSessionId: string | null
  selectedDetail: SessionDetailResponse | null
  loadingDetail: boolean
  actionError: string | null
  loadInitial: () => Promise<void>
  applyActiveState: (state: ActiveSessionState) => void
  applySessionsList: (sessions: SessionRecord[]) => void
  startSession: (request: StartSessionRequest) => Promise<void>
  pauseSession: () => Promise<void>
  resumeSession: () => Promise<void>
  endSession: () => Promise<void>
  renameSession: (sessionId: string, title: string) => Promise<void>
  deleteSession: (sessionId: string) => Promise<void>
  selectSession: (sessionId: string | null) => Promise<void>
  clearError: () => void
}

const INITIAL_ACTIVE_SESSION: ActiveSessionState = {
  sessionId: null,
  title: '',
  status: 'idle',
  mode: 'live',
  startedAtEpochMs: null,
  elapsedMs: 0,
  retainTranscripts: true,
  enableMicrophone: true,
  enableSystemAudio: true,
  consentConfirmed: false,
  errorMessage: null
}

export const useSessionStore = create<SessionStore>((set, get) => ({
  activeSession: INITIAL_ACTIVE_SESSION,
  sessions: [],
  selectedSessionId: null,
  selectedDetail: null,
  loadingDetail: false,
  actionError: null,

  loadInitial: async () => {
    const [activeSession, sessions] = await Promise.all([
      window.cue.sessions.getActive(),
      window.cue.sessions.list()
    ])
    set({ activeSession, sessions })
  },

  applyActiveState: (activeSession) => set({ activeSession }),

  applySessionsList: (sessions) => {
    set((state) => {
      if (state.selectedSessionId && !sessions.some((s) => s.id === state.selectedSessionId)) {
        return { sessions, selectedSessionId: null, selectedDetail: null }
      }
      if (state.selectedDetail) {
        const updatedSession = sessions.find((s) => s.id === state.selectedDetail?.session.id)
        if (updatedSession) {
          return {
            sessions,
            selectedDetail: { ...state.selectedDetail, session: updatedSession }
          }
        }
      }
      return { sessions }
    })
  },

  startSession: async (request) => {
    set({ actionError: null })
    try {
      const next = await window.cue.sessions.start(request)
      set({ activeSession: next })
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to start session.'
      set({ actionError: message })
      throw error
    }
  },

  pauseSession: async () => {
    set({ actionError: null })
    try {
      const next = await window.cue.sessions.pause()
      set({ activeSession: next })
    } catch (error) {
      set({ actionError: error instanceof Error ? error.message : 'Failed to pause session.' })
    }
  },

  resumeSession: async () => {
    set({ actionError: null })
    try {
      const next = await window.cue.sessions.resume()
      set({ activeSession: next })
    } catch (error) {
      set({ actionError: error instanceof Error ? error.message : 'Failed to resume session.' })
    }
  },

  endSession: async () => {
    set({ actionError: null })
    try {
      const next = await window.cue.sessions.end()
      set({ activeSession: next })
    } catch (error) {
      set({ actionError: error instanceof Error ? error.message : 'Failed to end session.' })
    }
  },

  renameSession: async (sessionId, title) => {
    set({ actionError: null })
    try {
      await window.cue.sessions.rename(sessionId, title)
    } catch (error) {
      set({ actionError: error instanceof Error ? error.message : 'Failed to rename session.' })
      throw error
    }
  },

  deleteSession: async (sessionId) => {
    set({ actionError: null })
    try {
      await window.cue.sessions.delete(sessionId)
      if (get().selectedSessionId === sessionId) {
        set({ selectedSessionId: null, selectedDetail: null })
      }
    } catch (error) {
      set({ actionError: error instanceof Error ? error.message : 'Failed to delete session.' })
      throw error
    }
  },

  selectSession: async (sessionId) => {
    if (!sessionId) {
      set({ selectedSessionId: null, selectedDetail: null, loadingDetail: false })
      return
    }
    set({ selectedSessionId: sessionId, loadingDetail: true })
    try {
      const detail = await window.cue.sessions.getDetail(sessionId)
      if (get().selectedSessionId === sessionId) {
        set({ selectedDetail: detail, loadingDetail: false })
      }
    } catch (error) {
      set({
        loadingDetail: false,
        actionError: error instanceof Error ? error.message : 'Failed to load session transcript.'
      })
    }
  },

  clearError: () => set({ actionError: null })
}))
