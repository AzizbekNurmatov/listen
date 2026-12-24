import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { DEFAULT_APP_SETTINGS } from '@shared/constants/transcription'
import type {
  AiErrorCode,
  AiProviderId,
  AnswerGenerationStatus,
  GeneratedAnswerRecord,
  QuestionSourceType
} from '@shared/types/ai'
import type {
  AnswerLengthPreset,
  ContextCategory,
  ContextItem,
  ContextItemKind,
  ContextSource,
  DocumentMetadata,
  SessionContextMetadata
} from '@shared/types/context'
import type { AppSettings } from '@shared/types/settings'
import type { SessionMode, SessionRecord, SessionStatus } from '@shared/types/session'
import type { AudioSource, SpeakerRole, TranscriptEntry } from '@shared/types/transcript'

interface SessionRow {
  id: string
  title: string
  status: string
  mode: string
  started_at: string
  ended_at: string | null
  duration_ms: number
  retain_transcripts: number
  error_message: string | null
  transcript_count: number
}

interface TranscriptRow {
  id: string
  session_id: string
  source: string
  speaker: string
  text: string
  start_time_ms: number
  end_time_ms: number
  is_final: number
  is_utterance_end: number
  created_at: string
}

interface ContextItemRow {
  id: string
  category: string
  kind: string
  session_id: string | null
  title: string
  content: string
  source: string
  enabled: number
  document_meta_json: string | null
  created_at: string
  updated_at: string
}

interface SessionContextMetadataRow {
  session_id: string
  company_name: string
  position_title: string
  interview_type: string
  answer_length_override: string | null
  updated_at: string
}

interface GeneratedAnswerRow {
  id: string
  session_id: string | null
  question_text: string
  question_source: string
  source_transcript_entry_id: string | null
  answer_text: string
  answer_length: string
  provider: string
  model: string
  status: string
  is_partial: number
  is_mock: number
  error_code: string | null
  error_message: string | null
  context_warnings_json: string | null
  created_at: string
  completed_at: string | null
}

function mapGeneratedAnswerRow(row: GeneratedAnswerRow): GeneratedAnswerRecord {
  let contextWarnings: string[] = []
  if (row.context_warnings_json) {
    try {
      const parsed = JSON.parse(row.context_warnings_json)
      if (Array.isArray(parsed)) {
        contextWarnings = parsed.filter((v): v is string => typeof v === 'string')
      }
    } catch {
      contextWarnings = []
    }
  }
  return {
    id: row.id,
    sessionId: row.session_id,
    questionText: row.question_text,
    questionSource: row.question_source as QuestionSourceType,
    sourceTranscriptEntryId: row.source_transcript_entry_id,
    answerText: row.answer_text,
    answerLength: row.answer_length as AnswerLengthPreset,
    provider: row.provider as AiProviderId,
    model: row.model,
    status: row.status as AnswerGenerationStatus,
    isPartial: row.is_partial === 1,
    isMock: row.is_mock === 1,
    errorCode: (row.error_code as AiErrorCode | null) ?? null,
    errorMessage: row.error_message,
    contextWarnings,
    createdAt: row.created_at,
    completedAt: row.completed_at
  }
}

function mapContextItemRow(row: ContextItemRow): ContextItem {
  let documentMeta: DocumentMetadata | null = null
  if (row.document_meta_json) {
    try {
      documentMeta = JSON.parse(row.document_meta_json) as DocumentMetadata
    } catch {
      documentMeta = null
    }
  }
  return {
    id: row.id,
    category: row.category as ContextCategory,
    kind: row.kind as ContextItemKind,
    sessionId: row.session_id,
    title: row.title,
    content: row.content,
    source: row.source as ContextSource,
    enabled: row.enabled === 1,
    documentMeta,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  }
}

function mapSessionContextMetadataRow(row: SessionContextMetadataRow): SessionContextMetadata {
  return {
    sessionId: row.session_id,
    companyName: row.company_name,
    positionTitle: row.position_title,
    interviewType: row.interview_type,
    answerLengthOverride: (row.answer_length_override as AnswerLengthPreset | null) ?? null,
    updatedAt: row.updated_at
  }
}

export interface CreateSessionInput {
  id: string
  title: string
  status: SessionStatus
  mode: SessionMode
  startedAt: string
  retainTranscripts: boolean
}

export interface UpdateSessionInput {
  id: string
  title?: string
  status?: SessionStatus
  endedAt?: string | null
  durationMs?: number
  errorMessage?: string | null
}

function mapSessionRow(row: SessionRow): SessionRecord {
  return {
    id: row.id,
    title: row.title,
    status: row.status as SessionStatus,
    mode: row.mode as SessionMode,
    startedAt: row.started_at,
    endedAt: row.ended_at,
    durationMs: row.duration_ms,
    retainTranscripts: row.retain_transcripts === 1,
    transcriptCount: Number(row.transcript_count ?? 0),
    errorMessage: row.error_message
  }
}

function mapTranscriptRow(row: TranscriptRow): TranscriptEntry {
  return {
    id: row.id,
    sessionId: row.session_id,
    source: row.source as AudioSource,
    speaker: row.speaker as SpeakerRole,
    text: row.text,
    startTimeMs: row.start_time_ms,
    endTimeMs: row.end_time_ms,
    isFinal: row.is_final === 1,
    isUtteranceEnd: row.is_utterance_end === 1,
    createdAt: row.created_at
  }
}

export class CueDatabase {
  private readonly db: DatabaseSync
  public readonly path: string

  constructor(databasePath: string) {
    this.path = databasePath
    if (databasePath !== ':memory:') {
      mkdirSync(dirname(databasePath), { recursive: true })
    }
    this.db = new DatabaseSync(databasePath)
    this.init()
  }

  private init(): void {
    this.db.exec('PRAGMA foreign_keys = ON;')
    if (this.path !== ':memory:') {
      this.db.exec('PRAGMA journal_mode = WAL;')
    }

    this.db.exec(`
      CREATE TABLE IF NOT EXISTS settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS sessions (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        status TEXT NOT NULL,
        mode TEXT NOT NULL DEFAULT 'live',
        started_at TEXT NOT NULL,
        ended_at TEXT,
        duration_ms INTEGER NOT NULL DEFAULT 0,
        retain_transcripts INTEGER NOT NULL DEFAULT 1,
        error_message TEXT
      );

      CREATE TABLE IF NOT EXISTS transcript_entries (
        id TEXT PRIMARY KEY,
        session_id TEXT NOT NULL,
        source TEXT NOT NULL,
        speaker TEXT NOT NULL,
        text TEXT NOT NULL,
        start_time_ms INTEGER NOT NULL,
        end_time_ms INTEGER NOT NULL,
        is_final INTEGER NOT NULL DEFAULT 1,
        is_utterance_end INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        FOREIGN KEY (session_id) REFERENCES sessions(id) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_transcript_session_time
        ON transcript_entries (session_id, start_time_ms, created_at);

      CREATE INDEX IF NOT EXISTS idx_sessions_started_at
        ON sessions (started_at DESC);

      CREATE TABLE IF NOT EXISTS context_items (
        id TEXT PRIMARY KEY,
        category TEXT NOT NULL,
        kind TEXT NOT NULL,
        session_id TEXT,
        title TEXT NOT NULL,
        content TEXT NOT NULL,
        source TEXT NOT NULL,
        enabled INTEGER NOT NULL DEFAULT 1,
        document_meta_json TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        FOREIGN KEY (session_id) REFERENCES sessions(id) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_context_category_session
        ON context_items (category, session_id, updated_at DESC);

      CREATE TABLE IF NOT EXISTS session_context_metadata (
        session_id TEXT PRIMARY KEY,
        company_name TEXT NOT NULL DEFAULT '',
        position_title TEXT NOT NULL DEFAULT '',
        interview_type TEXT NOT NULL DEFAULT '',
        answer_length_override TEXT,
        updated_at TEXT NOT NULL,
        FOREIGN KEY (session_id) REFERENCES sessions(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS generated_answers (
        id TEXT PRIMARY KEY,
        session_id TEXT,
        question_text TEXT NOT NULL,
        question_source TEXT NOT NULL,
        source_transcript_entry_id TEXT,
        answer_text TEXT NOT NULL,
        answer_length TEXT NOT NULL,
        provider TEXT NOT NULL,
        model TEXT NOT NULL,
        status TEXT NOT NULL,
        is_partial INTEGER NOT NULL DEFAULT 0,
        is_mock INTEGER NOT NULL DEFAULT 0,
        error_code TEXT,
        error_message TEXT,
        context_warnings_json TEXT,
        created_at TEXT NOT NULL,
        completed_at TEXT,
        FOREIGN KEY (session_id) REFERENCES sessions(id) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_answers_session_created
        ON generated_answers (session_id, created_at DESC);
    `)
  }

  getSettings(): AppSettings {
    const stmt = this.db.prepare('SELECT key, value FROM settings')
    const rows = stmt.all() as Array<{ key: string; value: string }>
    const stored: Partial<Record<keyof AppSettings, unknown>> = {}

    for (const row of rows) {
      if (row.key in DEFAULT_APP_SETTINGS) {
        try {
          stored[row.key as keyof AppSettings] = JSON.parse(row.value)
        } catch {
          // Ignore malformed value and fall back to default.
        }
      }
    }

    return {
      ...DEFAULT_APP_SETTINGS,
      ...(stored as Partial<AppSettings>)
    }
  }

  saveSettings(partial: Partial<AppSettings>): AppSettings {
    const now = new Date().toISOString()
    const upsert = this.db.prepare(`
      INSERT INTO settings (key, value, updated_at)
      VALUES (?, ?, ?)
      ON CONFLICT(key) DO UPDATE SET
        value = excluded.value,
        updated_at = excluded.updated_at
    `)

    this.db.exec('BEGIN')
    try {
      for (const [key, value] of Object.entries(partial)) {
        if (value === undefined || !(key in DEFAULT_APP_SETTINGS)) continue
        upsert.run(key, JSON.stringify(value), now)
      }
      this.db.exec('COMMIT')
    } catch (error) {
      this.db.exec('ROLLBACK')
      throw error
    }

    return this.getSettings()
  }

  createSession(input: CreateSessionInput): SessionRecord {
    const stmt = this.db.prepare(`
      INSERT INTO sessions (id, title, status, mode, started_at, ended_at, duration_ms, retain_transcripts, error_message)
      VALUES (?, ?, ?, ?, ?, NULL, 0, ?, NULL)
    `)
    stmt.run(
      input.id,
      input.title,
      input.status,
      input.mode,
      input.startedAt,
      input.retainTranscripts ? 1 : 0
    )
    const created = this.getSession(input.id)
    if (!created) {
      throw new Error(`Failed to read created session ${input.id}`)
    }
    return created
  }

  updateSession(input: UpdateSessionInput): SessionRecord | null {
    const existing = this.getSession(input.id)
    if (!existing) return null

    const nextTitle = input.title ?? existing.title
    const nextStatus = input.status ?? existing.status
    const nextEndedAt = input.endedAt !== undefined ? input.endedAt : existing.endedAt
    const nextDurationMs = input.durationMs ?? existing.durationMs
    const nextError =
      input.errorMessage !== undefined ? input.errorMessage : existing.errorMessage

    const stmt = this.db.prepare(`
      UPDATE sessions
      SET title = ?, status = ?, ended_at = ?, duration_ms = ?, error_message = ?
      WHERE id = ?
    `)
    stmt.run(nextTitle, nextStatus, nextEndedAt, nextDurationMs, nextError, input.id)
    return this.getSession(input.id)
  }

  getSession(sessionId: string): SessionRecord | null {
    const stmt = this.db.prepare(`
      SELECT
        s.*,
        (SELECT COUNT(*) FROM transcript_entries t WHERE t.session_id = s.id) AS transcript_count
      FROM sessions s
      WHERE s.id = ?
    `)
    const row = stmt.get(sessionId) as unknown as SessionRow | undefined
    return row ? mapSessionRow(row) : null
  }

  listSessions(): SessionRecord[] {
    const stmt = this.db.prepare(`
      SELECT
        s.*,
        (SELECT COUNT(*) FROM transcript_entries t WHERE t.session_id = s.id) AS transcript_count
      FROM sessions s
      ORDER BY s.started_at DESC
    `)
    const rows = stmt.all() as unknown as SessionRow[]
    return rows.map(mapSessionRow)
  }

  renameSession(sessionId: string, title: string): SessionRecord | null {
    return this.updateSession({ id: sessionId, title })
  }

  deleteSession(sessionId: string): boolean {
    const stmt = this.db.prepare('DELETE FROM sessions WHERE id = ?')
    const result = stmt.run(sessionId)
    return Number(result.changes) > 0
  }

  insertTranscriptEntry(entry: TranscriptEntry): void {
    const stmt = this.db.prepare(`
      INSERT OR REPLACE INTO transcript_entries (
        id, session_id, source, speaker, text, start_time_ms, end_time_ms, is_final, is_utterance_end, created_at
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `)
    stmt.run(
      entry.id,
      entry.sessionId,
      entry.source,
      entry.speaker,
      entry.text,
      entry.startTimeMs,
      entry.endTimeMs,
      entry.isFinal ? 1 : 0,
      entry.isUtteranceEnd ? 1 : 0,
      entry.createdAt
    )
  }

  markEntryUtteranceEnd(entryId: string): boolean {
    const stmt = this.db.prepare('UPDATE transcript_entries SET is_utterance_end = 1 WHERE id = ?')
    const result = stmt.run(entryId)
    return Number(result.changes) > 0
  }

  getSessionTranscripts(sessionId: string): TranscriptEntry[] {
    const stmt = this.db.prepare(`
      SELECT * FROM transcript_entries
      WHERE session_id = ?
      ORDER BY start_time_ms ASC, created_at ASC
    `)
    const rows = stmt.all(sessionId) as unknown as TranscriptRow[]
    return rows.map(mapTranscriptRow)
  }

  recoverInterruptedSessions(): number {
    const now = new Date().toISOString()
    const stmt = this.db.prepare(`
      UPDATE sessions
      SET status = 'completed',
          ended_at = COALESCE(ended_at, ?),
          error_message = COALESCE(error_message, 'Session ended when application closed')
      WHERE status IN ('starting', 'active', 'paused', 'ending')
    `)
    const result = stmt.run(now)
    return Number(result.changes)
  }

  listContextItems(filter?: {
    category?: ContextCategory
    sessionId?: string | null
    enabledOnly?: boolean
  }): ContextItem[] {
    const conditions: string[] = []
    const params: Array<string | number | null> = []

    if (filter?.category) {
      conditions.push('category = ?')
      params.push(filter.category)
    }
    if (filter?.sessionId !== undefined) {
      if (filter.sessionId === null) {
        conditions.push('session_id IS NULL')
      } else {
        conditions.push('session_id = ?')
        params.push(filter.sessionId)
      }
    }
    if (filter?.enabledOnly) {
      conditions.push('enabled = 1')
    }

    const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : ''
    const stmt = this.db.prepare(`
      SELECT * FROM context_items
      ${where}
      ORDER BY created_at ASC, updated_at DESC
    `)
    const rows = stmt.all(...params) as unknown as ContextItemRow[]
    return rows.map(mapContextItemRow)
  }

  getContextItem(id: string): ContextItem | null {
    const stmt = this.db.prepare('SELECT * FROM context_items WHERE id = ?')
    const row = stmt.get(id) as unknown as ContextItemRow | undefined
    return row ? mapContextItemRow(row) : null
  }

  createContextItem(item: ContextItem): ContextItem {
    const stmt = this.db.prepare(`
      INSERT INTO context_items (
        id, category, kind, session_id, title, content, source, enabled, document_meta_json, created_at, updated_at
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `)
    stmt.run(
      item.id,
      item.category,
      item.kind,
      item.sessionId,
      item.title,
      item.content,
      item.source,
      item.enabled ? 1 : 0,
      item.documentMeta ? JSON.stringify(item.documentMeta) : null,
      item.createdAt,
      item.updatedAt
    )
    const created = this.getContextItem(item.id)
    if (!created) {
      throw new Error(`Failed to read created context item ${item.id}`)
    }
    return created
  }

  updateContextItem(
    id: string,
    patch: {
      title?: string
      content?: string
      source?: ContextSource
      enabled?: boolean
      documentMeta?: DocumentMetadata | null
    }
  ): ContextItem | null {
    const existing = this.getContextItem(id)
    if (!existing) return null

    const nextTitle = patch.title ?? existing.title
    const nextContent = patch.content ?? existing.content
    const nextSource = patch.source ?? existing.source
    const nextEnabled = patch.enabled !== undefined ? patch.enabled : existing.enabled
    const nextDocMeta = patch.documentMeta !== undefined ? patch.documentMeta : existing.documentMeta
    const updatedAt = new Date().toISOString()

    const stmt = this.db.prepare(`
      UPDATE context_items
      SET title = ?, content = ?, source = ?, enabled = ?, document_meta_json = ?, updated_at = ?
      WHERE id = ?
    `)
    stmt.run(
      nextTitle,
      nextContent,
      nextSource,
      nextEnabled ? 1 : 0,
      nextDocMeta ? JSON.stringify(nextDocMeta) : null,
      updatedAt,
      id
    )
    return this.getContextItem(id)
  }

  deleteContextItem(id: string): boolean {
    const stmt = this.db.prepare('DELETE FROM context_items WHERE id = ?')
    const result = stmt.run(id)
    return Number(result.changes) > 0
  }

  getSessionContextMetadata(sessionId: string): SessionContextMetadata | null {
    const stmt = this.db.prepare('SELECT * FROM session_context_metadata WHERE session_id = ?')
    const row = stmt.get(sessionId) as unknown as SessionContextMetadataRow | undefined
    return row ? mapSessionContextMetadataRow(row) : null
  }

  upsertSessionContextMetadata(meta: SessionContextMetadata): SessionContextMetadata {
    const stmt = this.db.prepare(`
      INSERT INTO session_context_metadata (
        session_id, company_name, position_title, interview_type, answer_length_override, updated_at
      )
      VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(session_id) DO UPDATE SET
        company_name = excluded.company_name,
        position_title = excluded.position_title,
        interview_type = excluded.interview_type,
        answer_length_override = excluded.answer_length_override,
        updated_at = excluded.updated_at
    `)
    stmt.run(
      meta.sessionId,
      meta.companyName,
      meta.positionTitle,
      meta.interviewType,
      meta.answerLengthOverride,
      meta.updatedAt
    )
    const saved = this.getSessionContextMetadata(meta.sessionId)
    if (!saved) {
      throw new Error(`Failed to read session context metadata for ${meta.sessionId}`)
    }
    return saved
  }

  saveGeneratedAnswer(answer: GeneratedAnswerRecord): GeneratedAnswerRecord {
    const stmt = this.db.prepare(`
      INSERT OR REPLACE INTO generated_answers (
        id, session_id, question_text, question_source, source_transcript_entry_id,
        answer_text, answer_length, provider, model, status, is_partial, is_mock,
        error_code, error_message, context_warnings_json, created_at, completed_at
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `)
    stmt.run(
      answer.id,
      answer.sessionId,
      answer.questionText,
      answer.questionSource,
      answer.sourceTranscriptEntryId,
      answer.answerText,
      answer.answerLength,
      answer.provider,
      answer.model,
      answer.status,
      answer.isPartial ? 1 : 0,
      answer.isMock ? 1 : 0,
      answer.errorCode,
      answer.errorMessage,
      answer.contextWarnings.length > 0 ? JSON.stringify(answer.contextWarnings) : null,
      answer.createdAt,
      answer.completedAt
    )
    const saved = this.getGeneratedAnswer(answer.id)
    if (!saved) {
      throw new Error(`Failed to read saved generated answer ${answer.id}`)
    }
    return saved
  }

  getGeneratedAnswer(id: string): GeneratedAnswerRecord | null {
    const stmt = this.db.prepare('SELECT * FROM generated_answers WHERE id = ?')
    const row = stmt.get(id) as unknown as GeneratedAnswerRow | undefined
    return row ? mapGeneratedAnswerRow(row) : null
  }

  listGeneratedAnswers(sessionId: string | null): GeneratedAnswerRecord[] {
    if (sessionId === null) {
      const stmt = this.db.prepare(
        'SELECT * FROM generated_answers WHERE session_id IS NULL ORDER BY created_at DESC'
      )
      const rows = stmt.all() as unknown as GeneratedAnswerRow[]
      return rows.map(mapGeneratedAnswerRow)
    }
    const stmt = this.db.prepare(
      'SELECT * FROM generated_answers WHERE session_id = ? ORDER BY created_at DESC'
    )
    const rows = stmt.all(sessionId) as unknown as GeneratedAnswerRow[]
    return rows.map(mapGeneratedAnswerRow)
  }

  close(): void {
    this.db.close()
  }
}
