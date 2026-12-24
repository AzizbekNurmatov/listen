import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { ContextService } from '@main/services/context/contextService'
import { CueDatabase } from '@main/services/storage/database'

describe('ContextService', () => {
  let tempDir: string
  let dbPath: string

  beforeEach(() => {
    tempDir = mkdtempSync(join(tmpdir(), 'cue-context-test-'))
    dbPath = join(tempDir, 'cue.db')
  })

  afterEach(() => {
    rmSync(tempDir, { recursive: true, force: true })
  })

  it('persists, updates, toggles, and deletes persistent context across DB restarts', () => {
    const db1 = new CueDatabase(dbPath)
    const service1 = new ContextService(db1)

    const resume = service1.createItem({
      category: 'persistent',
      kind: 'resume',
      title: 'Default Resume',
      content: 'Senior TypeScript Engineer with Electron experience.',
      source: 'document_upload',
      enabled: true,
      documentMeta: {
        fileName: 'resume.pdf',
        fileExtension: '.pdf',
        mimeType: 'application/pdf',
        fileSizeBytes: 1024,
        charCount: 52,
        pageCount: 1,
        parsedAt: '2026-12-23T00:00:00.000Z'
      }
    })

    const instructions = service1.createItem({
      category: 'persistent',
      kind: 'personal_instructions',
      title: 'Personal Instructions',
      content: 'Keep answers direct and grounded.',
      source: 'manual'
    })

    db1.close()

    // Simulate app restart
    const db2 = new CueDatabase(dbPath)
    const service2 = new ContextService(db2)

    const items = service2.listPersistentItems()
    expect(items).toHaveLength(2)
    expect(items.find((i) => i.id === resume.id)?.documentMeta?.fileName).toBe('resume.pdf')

    // Disable instructions -> excluded from effective context
    service2.updateItem({ id: instructions.id, enabled: false })
    const effective = service2.getEffectiveContext(null)
    expect(effective.persistentItems.map((i) => i.id)).toEqual([resume.id])

    // Delete resume
    expect(service2.deleteItem(resume.id)).toBe(true)
    expect(service2.listPersistentItems()).toHaveLength(1)

    db2.close()
  })

  it('isolates session-specific and live context between unrelated sessions', () => {
    const db = new CueDatabase(':memory:')
    const service = new ContextService(db)

    service.createItem({
      category: 'persistent',
      kind: 'resume',
      title: 'Default Resume',
      content: 'Shared candidate resume.',
      source: 'manual'
    })

    const sessionA = '11111111-1111-4111-8111-111111111111'
    const sessionB = '22222222-2222-4222-8222-222222222222'
    db.createSession({
      id: sessionA,
      title: 'Company A',
      status: 'active',
      mode: 'manual',
      startedAt: '2026-12-23T10:00:00.000Z',
      retainTranscripts: true
    })
    db.createSession({
      id: sessionB,
      title: 'Company B',
      status: 'active',
      mode: 'manual',
      startedAt: '2026-12-23T11:00:00.000Z',
      retainTranscripts: true
    })

    service.attachPreSessionDraft(sessionA, {
      companyName: 'Acme Corp',
      positionTitle: 'Staff Engineer',
      interviewType: 'System Design',
      jobDescription: 'Design distributed checkout pipelines.',
      preparationNotes: 'Mention Redis caching.',
      sessionInstructions: 'Be concise on tradeoffs.',
      answerLengthOverride: 'detailed',
      supportingDocuments: [
        {
          id: 'doc-1',
          title: 'Acme Notes',
          content: 'Acme operates in 12 regions.',
          source: 'document_upload',
          documentMeta: null
        }
      ]
    })

    service.createItem({
      category: 'live',
      kind: 'live_clarification',
      sessionId: sessionA,
      title: 'Scale',
      content: 'Peak traffic is 20k RPS.',
      source: 'manual'
    })

    const effectiveA = service.getEffectiveContext(sessionA)
    expect(effectiveA.persistentItems).toHaveLength(1)
    expect(effectiveA.sessionMetadata?.companyName).toBe('Acme Corp')
    expect(effectiveA.sessionMetadata?.answerLengthOverride).toBe('detailed')
    expect(effectiveA.sessionItems).toHaveLength(4)
    expect(effectiveA.liveItems).toHaveLength(1)

    const effectiveB = service.getEffectiveContext(sessionB)
    expect(effectiveB.persistentItems).toHaveLength(1)
    expect(effectiveB.sessionMetadata).toBeNull()
    expect(effectiveB.sessionItems).toHaveLength(0)
    expect(effectiveB.liveItems).toHaveLength(0)

    // Deleting session A cascades session/live context while preserving persistent context
    expect(db.deleteSession(sessionA)).toBe(true)
    expect(service.getSessionContext(sessionA).sessionItems).toHaveLength(0)
    expect(service.getSessionContext(sessionA).liveItems).toHaveLength(0)
    expect(service.listPersistentItems()).toHaveLength(1)

    db.close()
  })

  it('rejects session/live context creation without a valid session ID', () => {
    const db = new CueDatabase(':memory:')
    const service = new ContextService(db)

    expect(() =>
      service.createItem({
        category: 'live',
        kind: 'live_detail',
        title: 'Detail',
        content: 'Missing session',
        source: 'manual'
      })
    ).toThrow(/requires an active session ID/i)

    expect(() =>
      service.createItem({
        category: 'session',
        kind: 'job_description',
        sessionId: '99999999-9999-4999-8999-999999999999',
        title: 'JD',
        content: 'Nonexistent session',
        source: 'paste'
      })
    ).toThrow(/does not exist/i)

    db.close()
  })
})
