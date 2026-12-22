import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { CueDatabase } from '@main/services/storage/database'
import { DEFAULT_APP_SETTINGS } from '@shared/constants/transcription'
import type { TranscriptEntry } from '@shared/types/transcript'

describe('CueDatabase', () => {
  let db: CueDatabase

  beforeEach(() => {
    db = new CueDatabase(':memory:')
  })

  afterEach(() => {
    db.close()
  })

  it('returns default settings and persists partial updates', () => {
    expect(db.getSettings()).toEqual(DEFAULT_APP_SETTINGS)

    const updated = db.saveSettings({
      language: 'en-GB',
      retainTranscripts: false,
      endpointingMs: 500,
      appearance: 'light'
    })

    expect(updated.language).toBe('en-GB')
    expect(updated.retainTranscripts).toBe(false)
    expect(updated.endpointingMs).toBe(500)
    expect(updated.appearance).toBe('light')
    expect(updated.enableMicrophone).toBe(true)
    expect(db.getSettings()).toEqual(updated)
  })

  it('creates, updates, renames, lists, and deletes sessions with transcript cascade', () => {
    const session = db.createSession({
      id: '11111111-1111-4111-8111-111111111111',
      title: 'Technical Screen',
      status: 'active',
      mode: 'live',
      startedAt: '2026-12-22T10:00:00.000Z',
      retainTranscripts: true
    })

    expect(session.transcriptCount).toBe(0)

    const entry1: TranscriptEntry = {
      id: 't1',
      sessionId: session.id,
      source: 'system',
      speaker: 'interviewer',
      text: 'Tell me about your recent project.',
      startTimeMs: 1200,
      endTimeMs: 3100,
      isFinal: true,
      isUtteranceEnd: false,
      createdAt: '2026-12-22T10:00:03.100Z'
    }
    const entry2: TranscriptEntry = {
      id: 't2',
      sessionId: session.id,
      source: 'microphone',
      speaker: 'self',
      text: 'I built a local-first Electron app.',
      startTimeMs: 3800,
      endTimeMs: 5900,
      isFinal: true,
      isUtteranceEnd: false,
      createdAt: '2026-12-22T10:00:05.900Z'
    }

    db.insertTranscriptEntry(entry2)
    db.insertTranscriptEntry(entry1)
    expect(db.markEntryUtteranceEnd('t1')).toBe(true)

    const ordered = db.getSessionTranscripts(session.id)
    expect(ordered.map((e) => e.id)).toEqual(['t1', 't2'])
    expect(ordered[0].isUtteranceEnd).toBe(true)
    expect(ordered[1].isUtteranceEnd).toBe(false)

    db.renameSession(session.id, 'Senior Engineer Interview')
    const listed = db.listSessions()
    expect(listed).toHaveLength(1)
    expect(listed[0].title).toBe('Senior Engineer Interview')
    expect(listed[0].transcriptCount).toBe(2)

    expect(db.deleteSession(session.id)).toBe(true)
    expect(db.getSession(session.id)).toBeNull()
    expect(db.getSessionTranscripts(session.id)).toEqual([])
  })

  it('recovers interrupted active/paused sessions on startup', () => {
    db.createSession({
      id: '22222222-2222-4222-8222-222222222222',
      title: 'Interrupted Call',
      status: 'active',
      mode: 'live',
      startedAt: '2026-12-22T09:00:00.000Z',
      retainTranscripts: true
    })
    db.createSession({
      id: '33333333-3333-4333-8333-333333333333',
      title: 'Paused Call',
      status: 'paused',
      mode: 'mock',
      startedAt: '2026-12-22T09:30:00.000Z',
      retainTranscripts: true
    })

    const recovered = db.recoverInterruptedSessions()
    expect(recovered).toBe(2)

    const sessions = db.listSessions()
    expect(sessions.every((s) => s.status === 'completed' && s.endedAt !== null)).toBe(true)
  })
})
