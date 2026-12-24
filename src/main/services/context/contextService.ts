import { randomUUID } from 'node:crypto'
import type {
  ContextCategory,
  ContextItem,
  ContextUpdatedEvent,
  CreateContextItemInput,
  PreSessionContextDraft,
  SessionContextBundle,
  SessionContextMetadata,
  UpdateContextItemInput,
  UpsertSessionMetadataInput
} from '@shared/types/context'
import type { CueDatabase } from '../storage/database'

export interface EffectiveContextSnapshot {
  persistentItems: ContextItem[]
  sessionMetadata: SessionContextMetadata | null
  sessionItems: ContextItem[]
  liveItems: ContextItem[]
}

export interface ContextServiceCallbacks {
  onContextChanged?: (event: ContextUpdatedEvent) => void
}

function emptySessionMetadata(sessionId: string): SessionContextMetadata {
  return {
    sessionId,
    companyName: '',
    positionTitle: '',
    interviewType: '',
    answerLengthOverride: null,
    updatedAt: new Date().toISOString()
  }
}

export class ContextService {
  private readonly db: CueDatabase
  private readonly callbacks: ContextServiceCallbacks

  constructor(db: CueDatabase, callbacks: ContextServiceCallbacks = {}) {
    this.db = db
    this.callbacks = callbacks
  }

  listPersistentItems(): ContextItem[] {
    return this.db.listContextItems({ category: 'persistent' })
  }

  getSessionContext(sessionId: string): SessionContextBundle {
    const metadata = this.db.getSessionContextMetadata(sessionId) ?? emptySessionMetadata(sessionId)
    const sessionItems = this.db.listContextItems({ category: 'session', sessionId })
    const liveItems = this.db.listContextItems({ category: 'live', sessionId })
    return {
      sessionId,
      metadata,
      sessionItems,
      liveItems
    }
  }

  getEffectiveContext(sessionId: string | null): EffectiveContextSnapshot {
    const persistentItems = this.db.listContextItems({
      category: 'persistent',
      enabledOnly: true
    })

    if (!sessionId) {
      return {
        persistentItems,
        sessionMetadata: null,
        sessionItems: [],
        liveItems: []
      }
    }

    const sessionMetadata = this.db.getSessionContextMetadata(sessionId)
    const sessionItems = this.db.listContextItems({
      category: 'session',
      sessionId,
      enabledOnly: true
    })
    const liveItems = this.db.listContextItems({
      category: 'live',
      sessionId,
      enabledOnly: true
    })

    return {
      persistentItems,
      sessionMetadata,
      sessionItems,
      liveItems
    }
  }

  createItem(input: CreateContextItemInput): ContextItem {
    const normalizedSessionId = input.category === 'persistent' ? null : (input.sessionId ?? null)

    if (input.category !== 'persistent') {
      if (!normalizedSessionId) {
        throw new Error(`Context category "${input.category}" requires an active session ID.`)
      }
      if (!this.db.getSession(normalizedSessionId)) {
        throw new Error(`Session "${normalizedSessionId}" does not exist.`)
      }
    }

    const now = new Date().toISOString()
    const item: ContextItem = {
      id: randomUUID(),
      category: input.category,
      kind: input.kind,
      sessionId: normalizedSessionId,
      title: input.title.trim(),
      content: input.content,
      source: input.source,
      enabled: input.enabled ?? true,
      documentMeta: input.documentMeta ?? null,
      createdAt: now,
      updatedAt: now
    }

    const created = this.db.createContextItem(item)
    this.emitChanged(created.category, created.sessionId)
    return created
  }

  updateItem(input: UpdateContextItemInput): ContextItem | null {
    const existing = this.db.getContextItem(input.id)
    if (!existing) return null

    const updated = this.db.updateContextItem(input.id, {
      title: input.title !== undefined ? input.title.trim() : undefined,
      content: input.content,
      source: input.source,
      enabled: input.enabled,
      documentMeta: input.documentMeta
    })

    if (updated) {
      this.emitChanged(updated.category, updated.sessionId)
    }
    return updated
  }

  deleteItem(id: string): boolean {
    const existing = this.db.getContextItem(id)
    if (!existing) return false
    const deleted = this.db.deleteContextItem(id)
    if (deleted) {
      this.emitChanged(existing.category, existing.sessionId)
    }
    return deleted
  }

  upsertSessionMetadata(input: UpsertSessionMetadataInput): SessionContextMetadata {
    if (!this.db.getSession(input.sessionId)) {
      throw new Error(`Session "${input.sessionId}" does not exist.`)
    }
    const existing =
      this.db.getSessionContextMetadata(input.sessionId) ?? emptySessionMetadata(input.sessionId)

    const next: SessionContextMetadata = {
      sessionId: input.sessionId,
      companyName:
        input.companyName !== undefined ? input.companyName.trim() : existing.companyName,
      positionTitle:
        input.positionTitle !== undefined ? input.positionTitle.trim() : existing.positionTitle,
      interviewType:
        input.interviewType !== undefined ? input.interviewType.trim() : existing.interviewType,
      answerLengthOverride:
        input.answerLengthOverride !== undefined
          ? input.answerLengthOverride
          : existing.answerLengthOverride,
      updatedAt: new Date().toISOString()
    }

    const saved = this.db.upsertSessionContextMetadata(next)
    this.emitChanged('session', input.sessionId)
    return saved
  }

  attachPreSessionDraft(sessionId: string, draft: PreSessionContextDraft): SessionContextBundle {
    if (!this.db.getSession(sessionId)) {
      throw new Error(`Session "${sessionId}" does not exist.`)
    }

    const now = new Date().toISOString()
    const hasMetadata =
      draft.companyName.trim().length > 0 ||
      draft.positionTitle.trim().length > 0 ||
      draft.interviewType.trim().length > 0 ||
      draft.answerLengthOverride !== null

    if (hasMetadata) {
      this.db.upsertSessionContextMetadata({
        sessionId,
        companyName: draft.companyName.trim(),
        positionTitle: draft.positionTitle.trim(),
        interviewType: draft.interviewType.trim(),
        answerLengthOverride: draft.answerLengthOverride,
        updatedAt: now
      })
    }

    if (draft.jobDescription.trim().length > 0) {
      this.db.createContextItem({
        id: randomUUID(),
        category: 'session',
        kind: 'job_description',
        sessionId,
        title: 'Job Description',
        content: draft.jobDescription.trim(),
        source: 'paste',
        enabled: true,
        documentMeta: null,
        createdAt: now,
        updatedAt: now
      })
    }

    if (draft.preparationNotes.trim().length > 0) {
      this.db.createContextItem({
        id: randomUUID(),
        category: 'session',
        kind: 'preparation_notes',
        sessionId,
        title: 'Preparation Notes',
        content: draft.preparationNotes.trim(),
        source: 'manual',
        enabled: true,
        documentMeta: null,
        createdAt: now,
        updatedAt: now
      })
    }

    if (draft.sessionInstructions.trim().length > 0) {
      this.db.createContextItem({
        id: randomUUID(),
        category: 'session',
        kind: 'session_instructions',
        sessionId,
        title: 'Session Instructions',
        content: draft.sessionInstructions.trim(),
        source: 'manual',
        enabled: true,
        documentMeta: null,
        createdAt: now,
        updatedAt: now
      })
    }

    for (const doc of draft.supportingDocuments) {
      if (!doc.content.trim()) continue
      this.db.createContextItem({
        id: randomUUID(),
        category: 'session',
        kind: 'supporting_document',
        sessionId,
        title: doc.title.trim() || 'Supporting Document',
        content: doc.content,
        source: doc.source,
        enabled: true,
        documentMeta: doc.documentMeta,
        createdAt: now,
        updatedAt: now
      })
    }

    this.emitChanged('session', sessionId)
    return this.getSessionContext(sessionId)
  }

  private emitChanged(category: ContextCategory, sessionId: string | null): void {
    const scope = category === 'persistent' ? 'persistent' : 'session'
    this.callbacks.onContextChanged?.({ scope, sessionId })
  }
}
