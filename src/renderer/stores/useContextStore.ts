import { create } from 'zustand'
import {
  createEmptyPreSessionDraft,
  type ContextItem,
  type ContextUpdatedEvent,
  type CreateContextItemInput,
  type PreSessionContextDraft,
  type PreSessionSupportingDocument,
  type SessionContextBundle,
  type UpdateContextItemInput,
  type UpsertSessionMetadataInput
} from '@shared/types/context'

interface ContextStore {
  persistentItems: ContextItem[]
  sessionBundle: SessionContextBundle | null
  preSessionDraft: PreSessionContextDraft
  loaded: boolean
  loading: boolean
  error: string | null

  loadPersistent: () => Promise<void>
  loadSessionContext: (sessionId: string | null) => Promise<void>
  handleContextUpdatedEvent: (event: ContextUpdatedEvent, activeSessionId: string | null) => Promise<void>

  createItem: (input: CreateContextItemInput) => Promise<ContextItem>
  updateItem: (input: UpdateContextItemInput) => Promise<ContextItem | null>
  deleteItem: (id: string) => Promise<boolean>
  upsertSessionMetadata: (input: UpsertSessionMetadataInput) => Promise<void>

  updatePreSessionDraft: (patch: Partial<PreSessionContextDraft>) => void
  addDraftSupportingDocument: (doc: PreSessionSupportingDocument) => void
  removeDraftSupportingDocument: (id: string) => void
  resetPreSessionDraft: () => void
  clearError: () => void
}

export const useContextStore = create<ContextStore>((set, get) => ({
  persistentItems: [],
  sessionBundle: null,
  preSessionDraft: createEmptyPreSessionDraft(),
  loaded: false,
  loading: false,
  error: null,

  loadPersistent: async () => {
    set({ loading: true, error: null })
    try {
      const persistentItems = await window.cue.context.listPersistent()
      set({ persistentItems, loaded: true, loading: false })
    } catch (error) {
      set({
        loading: false,
        error: error instanceof Error ? error.message : 'Failed to load persistent context.'
      })
    }
  },

  loadSessionContext: async (sessionId) => {
    if (!sessionId) {
      set({ sessionBundle: null })
      return
    }
    try {
      const sessionBundle = await window.cue.context.getSession(sessionId)
      set({ sessionBundle })
    } catch (error) {
      set({
        error: error instanceof Error ? error.message : 'Failed to load session context.'
      })
    }
  },

  handleContextUpdatedEvent: async (event, activeSessionId) => {
    if (event.scope === 'persistent') {
      await get().loadPersistent()
    } else if (event.sessionId && event.sessionId === activeSessionId) {
      await get().loadSessionContext(activeSessionId)
    }
  },

  createItem: async (input) => {
    set({ error: null })
    try {
      const created = await window.cue.context.createItem(input)
      if (created.category === 'persistent') {
        await get().loadPersistent()
      } else if (created.sessionId && created.sessionId === get().sessionBundle?.sessionId) {
        await get().loadSessionContext(created.sessionId)
      }
      return created
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to save context item.'
      set({ error: message })
      throw error
    }
  },

  updateItem: async (input) => {
    set({ error: null })
    try {
      const updated = await window.cue.context.updateItem(input)
      if (updated?.category === 'persistent') {
        await get().loadPersistent()
      } else if (updated?.sessionId && updated.sessionId === get().sessionBundle?.sessionId) {
        await get().loadSessionContext(updated.sessionId)
      }
      return updated
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to update context item.'
      set({ error: message })
      throw error
    }
  },

  deleteItem: async (id) => {
    set({ error: null })
    try {
      const existingPersistent = get().persistentItems.some((item) => item.id === id)
      const activeSessionId = get().sessionBundle?.sessionId ?? null
      const deleted = await window.cue.context.deleteItem(id)
      if (deleted) {
        if (existingPersistent) {
          await get().loadPersistent()
        } else if (activeSessionId) {
          await get().loadSessionContext(activeSessionId)
        }
      }
      return deleted
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to delete context item.'
      set({ error: message })
      throw error
    }
  },

  upsertSessionMetadata: async (input) => {
    set({ error: null })
    try {
      await window.cue.context.upsertSessionMetadata(input)
      if (input.sessionId === get().sessionBundle?.sessionId) {
        await get().loadSessionContext(input.sessionId)
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to save session details.'
      set({ error: message })
      throw error
    }
  },

  updatePreSessionDraft: (patch) =>
    set((state) => ({
      preSessionDraft: {
        ...state.preSessionDraft,
        ...patch
      }
    })),

  addDraftSupportingDocument: (doc) =>
    set((state) => ({
      preSessionDraft: {
        ...state.preSessionDraft,
        supportingDocuments: [...state.preSessionDraft.supportingDocuments, doc]
      }
    })),

  removeDraftSupportingDocument: (id) =>
    set((state) => ({
      preSessionDraft: {
        ...state.preSessionDraft,
        supportingDocuments: state.preSessionDraft.supportingDocuments.filter((d) => d.id !== id)
      }
    })),

  resetPreSessionDraft: () => set({ preSessionDraft: createEmptyPreSessionDraft() }),

  clearError: () => set({ error: null })
}))
