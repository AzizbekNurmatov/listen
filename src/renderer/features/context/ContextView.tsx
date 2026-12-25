import { useState } from 'react'
import { Check, FileText, Layers, Plus, Trash2 } from 'lucide-react'
import {
  INTERVIEW_TYPES,
  type AnswerLengthPreset,
  type ContextItem,
  type ParsedDocumentResult,
  type PersistentContextKind
} from '@shared/types/context'
import { useContextStore } from '@/stores/useContextStore'
import { useSessionStore } from '@/stores/useSessionStore'
import { useSettingsStore } from '@/stores/useSettingsStore'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Textarea } from '@/components/ui/textarea'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'
import { DocumentDropzone } from './DocumentDropzone'

const ANSWER_LENGTH_OPTIONS: Array<{
  value: AnswerLengthPreset
  label: string
  hint: string
}> = [
  { value: 'short', label: 'Short', hint: '~10–20s spoken' },
  { value: 'standard', label: 'Standard', hint: '~20–40s spoken' },
  { value: 'detailed', label: 'Detailed', hint: '~45–90s spoken' }
]

interface SingletonPersistentEditorProps {
  kind: PersistentContextKind
  title: string
  description: string
  placeholder: string
  item: ContextItem | null
  allowDocumentUpload?: boolean
  rows?: number
  onSaved?: () => void
}

function SingletonPersistentEditor({
  kind,
  title,
  description,
  placeholder,
  item,
  allowDocumentUpload = false,
  rows = 5
}: SingletonPersistentEditorProps) {
  const createItem = useContextStore((s) => s.createItem)
  const updateItem = useContextStore((s) => s.updateItem)
  const deleteItem = useContextStore((s) => s.deleteItem)

  const [draftOverride, setDraftOverride] = useState<string | null>(null)
  const [savedFlag, setSavedFlag] = useState(false)
  const [saving, setSaving] = useState(false)
  const [editorExpandedOverride, setEditorExpandedOverride] = useState<boolean | null>(null)

  const persistedContent = item?.content ?? ''
  const draft = draftOverride ?? persistedContent
  const showTextEditor =
    editorExpandedOverride ?? (!allowDocumentUpload || !item?.documentMeta)

  const dirty = draftOverride !== null && draftOverride !== persistedContent

  const handleSave = async () => {
    const trimmed = draft.trim()
    setSaving(true)
    try {
      if (!trimmed) {
        if (item) {
          await deleteItem(item.id)
        }
        setDraftOverride(null)
        return
      }
      if (item) {
        await updateItem({
          id: item.id,
          content: trimmed,
          source: item.documentMeta && item.content === trimmed ? item.source : 'paste'
        })
      } else {
        await createItem({
          category: 'persistent',
          kind,
          title,
          content: trimmed,
          source: 'manual',
          enabled: true
        })
      }
      setDraftOverride(null)
      setSavedFlag(true)
      window.setTimeout(() => setSavedFlag(false), 1600)
    } finally {
      setSaving(false)
    }
  }

  const handleToggleEnabled = async (checked: boolean) => {
    if (!item) return
    await updateItem({ id: item.id, enabled: checked })
  }

  const handleDocumentParsed = async (result: ParsedDocumentResult) => {
    if (item) {
      await updateItem({
        id: item.id,
        title: title,
        content: result.text,
        source: 'document_upload',
        documentMeta: result.metadata,
        enabled: true
      })
    } else {
      await createItem({
        category: 'persistent',
        kind,
        title,
        content: result.text,
        source: 'document_upload',
        documentMeta: result.metadata,
        enabled: true
      })
    }
    setDraftOverride(null)
    setEditorExpandedOverride(false)
  }

  const handleRemove = async () => {
    if (!item) return
    await deleteItem(item.id)
    setDraftOverride(null)
    setEditorExpandedOverride(true)
  }

  return (
    <div className="rounded-xl border border-border/80 bg-surface p-5 shadow-[var(--shadow-card)] space-y-3">
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-xs font-semibold text-foreground">{title}</h2>
            {item && (
              <Badge variant={item.enabled ? 'success' : 'neutral'}>
                {item.enabled ? 'Active' : 'Disabled'}
              </Badge>
            )}
          </div>
          <p className="mt-0.5 text-[11px] text-muted-foreground">{description}</p>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {item && (
            <Switch
              checked={item.enabled}
              onCheckedChange={(checked) => void handleToggleEnabled(checked)}
              aria-label={`Toggle ${title}`}
            />
          )}
        </div>
      </div>

      {allowDocumentUpload && (
        <DocumentDropzone
          label="Upload resume (PDF, DOCX, or TXT)"
          existingDocument={
            item
              ? {
                  title: item.title,
                  content: item.content,
                  documentMeta: item.documentMeta
                }
              : null
          }
          onParsed={handleDocumentParsed}
          onRemove={item ? handleRemove : undefined}
          onPasteFallback={() => setEditorExpandedOverride(true)}
          compact
        />
      )}

      {allowDocumentUpload && item?.documentMeta && (
        <div className="flex items-center justify-between text-[11px] text-muted-foreground">
          <span>Extracted text is stored locally so it does not need re-parsing.</span>
          <button
            type="button"
            onClick={() => setEditorExpandedOverride(!showTextEditor)}
            className="text-accent hover:underline cursor-pointer"
          >
            {showTextEditor ? 'Hide manual editor' : 'Edit extracted text'}
          </button>
        </div>
      )}

      {showTextEditor && (
        <div className="space-y-2">
          <Textarea
            rows={rows}
            value={draft}
            onChange={(e) => setDraftOverride(e.target.value)}
            placeholder={placeholder}
          />
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] text-muted-foreground font-mono">
              {draft.trim().length.toLocaleString()} chars
            </span>
            <div className="flex items-center gap-1.5">
              {item && !allowDocumentUpload && (
                <Button size="sm" variant="ghost" onClick={() => void handleRemove()}>
                  <Trash2 className="h-3 w-3" />
                  Clear
                </Button>
              )}
              <Button
                size="sm"
                variant={dirty ? 'default' : 'secondary'}
                disabled={saving || (!dirty && !savedFlag)}
                onClick={() => void handleSave()}
              >
                {savedFlag ? (
                  <>
                    <Check className="h-3 w-3" />
                    Saved
                  </>
                ) : saving ? (
                  'Saving…'
                ) : (
                  'Save'
                )}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

export function ContextView() {
  const persistentItems = useContextStore((s) => s.persistentItems)
  const sessionBundle = useContextStore((s) => s.sessionBundle)
  const preSessionDraft = useContextStore((s) => s.preSessionDraft)
  const error = useContextStore((s) => s.error)
  const createItem = useContextStore((s) => s.createItem)
  const updateItem = useContextStore((s) => s.updateItem)
  const deleteItem = useContextStore((s) => s.deleteItem)
  const upsertSessionMetadata = useContextStore((s) => s.upsertSessionMetadata)
  const updatePreSessionDraft = useContextStore((s) => s.updatePreSessionDraft)
  const addDraftSupportingDocument = useContextStore((s) => s.addDraftSupportingDocument)
  const removeDraftSupportingDocument = useContextStore((s) => s.removeDraftSupportingDocument)
  const resetPreSessionDraft = useContextStore((s) => s.resetPreSessionDraft)

  const activeSession = useSessionStore((s) => s.activeSession)
  const settings = useSettingsStore((s) => s.settings)
  const updateSettings = useSettingsStore((s) => s.updateSettings)

  const [tab, setTab] = useState<'persistent' | 'session'>('persistent')
  const [newDocTitle, setNewDocTitle] = useState('')
  const [newDocContent, setNewDocContent] = useState('')

  const findPersistent = (kind: PersistentContextKind) =>
    persistentItems.find((item) => item.kind === kind) ?? null

  const extraPersistentDocs = persistentItems.filter(
    (item) => item.kind === 'supporting_document'
  )

  const isSessionOpen =
    activeSession.sessionId !== null &&
    (activeSession.status === 'active' ||
      activeSession.status === 'starting' ||
      activeSession.status === 'paused')

  const handleAddPersistentSupportingDoc = async (result: ParsedDocumentResult) => {
    await createItem({
      category: 'persistent',
      kind: 'supporting_document',
      title: result.suggestedTitle,
      content: result.text,
      source: 'document_upload',
      documentMeta: result.metadata,
      enabled: true
    })
  }

  const handleAddSessionSupportingDoc = async (result: ParsedDocumentResult) => {
    if (isSessionOpen && activeSession.sessionId) {
      await createItem({
        category: 'session',
        kind: 'supporting_document',
        sessionId: activeSession.sessionId,
        title: result.suggestedTitle,
        content: result.text,
        source: 'document_upload',
        documentMeta: result.metadata,
        enabled: true
      })
    } else {
      addDraftSupportingDocument({
        id: crypto.randomUUID(),
        title: result.suggestedTitle,
        content: result.text,
        source: 'document_upload',
        documentMeta: result.metadata
      })
    }
  }

  const handleAddManualSessionNote = async () => {
    const title = newDocTitle.trim() || 'Supporting Note'
    const content = newDocContent.trim()
    if (!content) return

    if (isSessionOpen && activeSession.sessionId) {
      await createItem({
        category: 'session',
        kind: 'supporting_document',
        sessionId: activeSession.sessionId,
        title,
        content,
        source: 'manual',
        enabled: true
      })
    } else {
      addDraftSupportingDocument({
        id: crypto.randomUUID(),
        title,
        content,
        source: 'manual',
        documentMeta: null
      })
    }
    setNewDocTitle('')
    setNewDocContent('')
  }

  const activeSessionId = isSessionOpen ? activeSession.sessionId : null
  const activeJd = sessionBundle?.sessionItems.find((i) => i.kind === 'job_description') ?? null
  const activePrep = sessionBundle?.sessionItems.find((i) => i.kind === 'preparation_notes') ?? null
  const activeSessionInst =
    sessionBundle?.sessionItems.find((i) => i.kind === 'session_instructions') ?? null
  const activeSessionDocs =
    sessionBundle?.sessionItems.filter((i) => i.kind === 'supporting_document') ?? []

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      <header className="flex h-12 shrink-0 items-center justify-between border-b border-border/80 bg-surface px-6">
        <div className="flex items-center gap-2">
          <Layers className="h-3.5 w-3.5 text-accent" />
          <h1 className="text-[13px] font-semibold tracking-tight">Context</h1>
        </div>
        <span className="text-[11px] text-muted-foreground">
          Stored locally · Sent to AI only when generating an answer
        </span>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
        <div className="mx-auto max-w-3xl space-y-4">
          {error && (
            <div className="rounded-md border border-danger/30 bg-danger-muted px-3 py-2 text-xs text-danger">
              {error}
            </div>
          )}

          <Tabs value={tab} onValueChange={(v) => setTab(v as 'persistent' | 'session')}>
            <TabsList>
              <TabsTrigger value="persistent">Persistent Profile</TabsTrigger>
              <TabsTrigger value="session">
                {isSessionOpen ? 'Active Session Context' : 'Next Session Prep'}
              </TabsTrigger>
            </TabsList>

            {/* PERSISTENT CONTEXT */}
            <TabsContent value="persistent" className="space-y-4">
              <div className="rounded-xl border border-border/80 bg-surface p-5 shadow-[var(--shadow-card)] flex flex-wrap items-center justify-between gap-3">
                <div>
                  <Label>Default Answer Length</Label>
                  <p className="mt-0.5 text-[11px] text-muted-foreground">
                    Applied automatically to new sessions. You can override it per session or before
                    any answer.
                  </p>
                </div>
                <div className="flex items-center gap-0.5 rounded-lg border border-border/80 bg-surface-elevated p-0.5">
                  {ANSWER_LENGTH_OPTIONS.map((opt) => {
                    const active = settings.defaultAnswerLength === opt.value
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => void updateSettings({ defaultAnswerLength: opt.value })}
                        title={opt.hint}
                        className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition-all cursor-pointer ${
                          active
                            ? 'bg-surface text-foreground shadow-2xs ring-1 ring-border/70'
                            : 'text-muted-foreground hover:text-foreground'
                        }`}
                      >
                        {opt.label}
                      </button>
                    )
                  })}
                </div>
              </div>

              <SingletonPersistentEditor
                kind="resume"
                title="Default Resume"
                description="Uploaded or pasted once and automatically included across all interview sessions."
                placeholder="Paste your resume text here if not uploading a file…"
                item={findPersistent('resume')}
                allowDocumentUpload
                rows={8}
              />

              <SingletonPersistentEditor
                kind="background"
                title="Professional Background"
                description="Highlights, core strengths, target domain, or key project summaries beyond your resume."
                placeholder="e.g., 7 years building TypeScript, React, Node.js, and distributed backend systems…"
                item={findPersistent('background')}
                rows={4}
              />

              <SingletonPersistentEditor
                kind="personal_instructions"
                title="Personal Instructions"
                description="Your preferred tone, framing, and emphasis. Factual accuracy rules still apply."
                placeholder="e.g., Keep explanations pragmatic and concrete. Highlight ownership and tradeoffs."
                item={findPersistent('personal_instructions')}
                rows={4}
              />

              <SingletonPersistentEditor
                kind="answering_preferences"
                title="Answering Preferences"
                description="Additional style preferences such as pacing, terminology, or topics to emphasize."
                placeholder="e.g., Prefer simple spoken English; explain acronyms briefly if uncommon."
                item={findPersistent('answering_preferences')}
                rows={3}
              />

              <div className="rounded-xl border border-border/80 bg-surface p-5 shadow-[var(--shadow-card)] space-y-3">
                <div>
                  <h2 className="text-xs font-semibold text-foreground">
                    Additional Supporting Documents
                  </h2>
                  <p className="mt-0.5 text-[11px] text-muted-foreground">
                    Optional reusable documents (project notes, brag sheet, architecture write-ups).
                  </p>
                </div>

                <DocumentDropzone
                  label="Add reusable supporting document"
                  onParsed={handleAddPersistentSupportingDoc}
                  compact
                />

                {extraPersistentDocs.length > 0 && (
                  <div className="divide-y divide-border rounded-md border border-border bg-surface-elevated">
                    {extraPersistentDocs.map((doc) => (
                      <div key={doc.id} className="flex items-center justify-between gap-3 px-3 py-2">
                        <div className="flex min-w-0 items-center gap-2">
                          <FileText className="h-3.5 w-3.5 shrink-0 text-accent" />
                          <div className="min-w-0">
                            <p className="truncate text-xs font-medium">{doc.title}</p>
                            <p className="text-[10px] text-muted-foreground font-mono">
                              {doc.content.length.toLocaleString()} chars
                            </p>
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          <Switch
                            checked={doc.enabled}
                            onCheckedChange={(enabled) =>
                              void updateItem({ id: doc.id, enabled })
                            }
                          />
                          <Button
                            size="icon"
                            variant="ghost"
                            onClick={() => void deleteItem(doc.id)}
                            className="text-muted-foreground hover:text-danger"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </TabsContent>

            {/* SESSION-SPECIFIC CONTEXT */}
            <TabsContent value="session" className="space-y-4">
              <div className="rounded-xl border border-border/80 bg-surface p-5 shadow-[var(--shadow-card)] space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h2 className="text-xs font-semibold text-foreground">
                      {isSessionOpen
                        ? `Editing Active Session: ${activeSession.title}`
                        : 'Prepare Next Interview Session'}
                    </h2>
                    <p className="mt-0.5 text-[11px] text-muted-foreground">
                      Session-specific context stays isolated to this interview and never carries
                      over to unrelated sessions.
                    </p>
                  </div>
                  {!isSessionOpen && (
                    <Button size="sm" variant="ghost" onClick={resetPreSessionDraft}>
                      Reset Draft
                    </Button>
                  )}
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="ctx-company">Company name (optional)</Label>
                    <Input
                      id="ctx-company"
                      placeholder="e.g., Acme Corp"
                      value={
                        activeSessionId
                          ? (sessionBundle?.metadata.companyName ?? '')
                          : preSessionDraft.companyName
                      }
                      onChange={(e) => {
                        const value = e.target.value
                        if (activeSessionId) {
                          void upsertSessionMetadata({
                            sessionId: activeSessionId,
                            companyName: value
                          })
                        } else {
                          updatePreSessionDraft({ companyName: value })
                        }
                      }}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="ctx-position">Position title (optional)</Label>
                    <Input
                      id="ctx-position"
                      placeholder="e.g., Senior Software Engineer"
                      value={
                        activeSessionId
                          ? (sessionBundle?.metadata.positionTitle ?? '')
                          : preSessionDraft.positionTitle
                      }
                      onChange={(e) => {
                        const value = e.target.value
                        if (activeSessionId) {
                          void upsertSessionMetadata({
                            sessionId: activeSessionId,
                            positionTitle: value
                          })
                        } else {
                          updatePreSessionDraft({ positionTitle: value })
                        }
                      }}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label>Interview type (optional)</Label>
                    <Select
                      value={
                        (activeSessionId
                          ? sessionBundle?.metadata.interviewType
                          : preSessionDraft.interviewType) || 'none'
                      }
                      onValueChange={(val) => {
                        const next = val === 'none' ? '' : val
                        if (activeSessionId) {
                          void upsertSessionMetadata({
                            sessionId: activeSessionId,
                            interviewType: next
                          })
                        } else {
                          updatePreSessionDraft({ interviewType: next })
                        }
                      }}
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="Select interview type" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">Not specified</SelectItem>
                        {INTERVIEW_TYPES.map((type) => (
                          <SelectItem key={type} value={type}>
                            {type}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1.5">
                    <Label>Session answer length</Label>
                    <Select
                      value={
                        (activeSessionId
                          ? sessionBundle?.metadata.answerLengthOverride
                          : preSessionDraft.answerLengthOverride) ?? 'default'
                      }
                      onValueChange={(val) => {
                        const override =
                          val === 'default' ? null : (val as AnswerLengthPreset)
                        if (activeSessionId) {
                          void upsertSessionMetadata({
                            sessionId: activeSessionId,
                            answerLengthOverride: override
                          })
                        } else {
                          updatePreSessionDraft({ answerLengthOverride: override })
                        }
                      }}
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="default">
                          Use default ({settings.defaultAnswerLength})
                        </SelectItem>
                        {ANSWER_LENGTH_OPTIONS.map((opt) => (
                          <SelectItem key={opt.value} value={opt.value}>
                            {opt.label} ({opt.hint})
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              </div>

              <SessionTextSection
                label="Job Description"
                description="Paste or upload the job description for this interview."
                placeholder="Paste the job posting, responsibilities, and required qualifications…"
                rows={7}
                value={activeSessionId ? (activeJd?.content ?? '') : preSessionDraft.jobDescription}
                onUploadParsed={async (result) => {
                  if (activeSessionId) {
                    if (activeJd) {
                      await updateItem({
                        id: activeJd.id,
                        content: result.text,
                        source: 'document_upload',
                        documentMeta: result.metadata,
                        enabled: true
                      })
                    } else {
                      await createItem({
                        category: 'session',
                        kind: 'job_description',
                        sessionId: activeSessionId,
                        title: 'Job Description',
                        content: result.text,
                        source: 'document_upload',
                        documentMeta: result.metadata,
                        enabled: true
                      })
                    }
                  } else {
                    updatePreSessionDraft({ jobDescription: result.text })
                  }
                }}
                onChange={(val) => {
                  if (!activeSessionId) {
                    updatePreSessionDraft({ jobDescription: val })
                  }
                }}
                onSaveActive={
                  activeSessionId
                    ? async (val) => {
                        const trimmed = val.trim()
                        if (!trimmed) {
                          if (activeJd) await deleteItem(activeJd.id)
                          return
                        }
                        if (activeJd) {
                          await updateItem({ id: activeJd.id, content: trimmed, source: 'paste' })
                        } else {
                          await createItem({
                            category: 'session',
                            kind: 'job_description',
                            sessionId: activeSessionId,
                            title: 'Job Description',
                            content: trimmed,
                            source: 'paste',
                            enabled: true
                          })
                        }
                      }
                    : undefined
                }
              />

              <SessionTextSection
                label="Preparation Notes"
                description="Key stories, questions, company research, or talking points for this role."
                placeholder="e.g., Mention the migration project and how we reduced p95 latency…"
                rows={4}
                value={
                  activeSessionId ? (activePrep?.content ?? '') : preSessionDraft.preparationNotes
                }
                onChange={(val) => {
                  if (!activeSessionId) {
                    updatePreSessionDraft({ preparationNotes: val })
                  }
                }}
                onSaveActive={
                  activeSessionId
                    ? async (val) => {
                        const trimmed = val.trim()
                        if (!trimmed) {
                          if (activePrep) await deleteItem(activePrep.id)
                          return
                        }
                        if (activePrep) {
                          await updateItem({ id: activePrep.id, content: trimmed })
                        } else {
                          await createItem({
                            category: 'session',
                            kind: 'preparation_notes',
                            sessionId: activeSessionId,
                            title: 'Preparation Notes',
                            content: trimmed,
                            source: 'manual',
                            enabled: true
                          })
                        }
                      }
                    : undefined
                }
              />

              <SessionTextSection
                label="Session-Specific Instructions"
                description="Temporary answering guidance specific to this interview."
                placeholder="e.g., Emphasize frontend architecture and accessibility experience for this panel."
                rows={3}
                value={
                  activeSessionId
                    ? (activeSessionInst?.content ?? '')
                    : preSessionDraft.sessionInstructions
                }
                onChange={(val) => {
                  if (!activeSessionId) {
                    updatePreSessionDraft({ sessionInstructions: val })
                  }
                }}
                onSaveActive={
                  activeSessionId
                    ? async (val) => {
                        const trimmed = val.trim()
                        if (!trimmed) {
                          if (activeSessionInst) await deleteItem(activeSessionInst.id)
                          return
                        }
                        if (activeSessionInst) {
                          await updateItem({ id: activeSessionInst.id, content: trimmed })
                        } else {
                          await createItem({
                            category: 'session',
                            kind: 'session_instructions',
                            sessionId: activeSessionId,
                            title: 'Session Instructions',
                            content: trimmed,
                            source: 'manual',
                            enabled: true
                          })
                        }
                      }
                    : undefined
                }
              />

              <div className="rounded-xl border border-border/80 bg-surface p-5 shadow-[var(--shadow-card)] space-y-3">
                <div>
                  <h2 className="text-xs font-semibold text-foreground">Supporting Documents</h2>
                  <p className="mt-0.5 text-[11px] text-muted-foreground">
                    Attach role-specific PDF/DOCX/TXT files or quick notes for this session only.
                  </p>
                </div>

                <DocumentDropzone
                  label="Attach supporting document to this session"
                  onParsed={handleAddSessionSupportingDoc}
                  compact
                />

                <div className="rounded-md border border-border bg-surface-elevated p-3 space-y-2">
                  <Input
                    placeholder="Note title (e.g., Team architecture notes)"
                    value={newDocTitle}
                    onChange={(e) => setNewDocTitle(e.target.value)}
                  />
                  <Textarea
                    rows={2}
                    placeholder="Paste quick supporting reference text…"
                    value={newDocContent}
                    onChange={(e) => setNewDocContent(e.target.value)}
                  />
                  <div className="flex justify-end">
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={!newDocContent.trim()}
                      onClick={() => void handleAddManualSessionNote()}
                    >
                      <Plus className="h-3 w-3" />
                      Add Note
                    </Button>
                  </div>
                </div>

                {(activeSessionId ? activeSessionDocs : preSessionDraft.supportingDocuments).length >
                  0 && (
                  <div className="divide-y divide-border rounded-md border border-border bg-surface-elevated">
                    {activeSessionId
                      ? activeSessionDocs.map((doc) => (
                          <div
                            key={doc.id}
                            className="flex items-center justify-between gap-3 px-3 py-2"
                          >
                            <div className="flex min-w-0 items-center gap-2">
                              <FileText className="h-3.5 w-3.5 shrink-0 text-accent" />
                              <div className="min-w-0">
                                <p className="truncate text-xs font-medium">{doc.title}</p>
                                <p className="text-[10px] text-muted-foreground font-mono">
                                  {doc.content.length.toLocaleString()} chars
                                </p>
                              </div>
                            </div>
                            <div className="flex shrink-0 items-center gap-2">
                              <Switch
                                checked={doc.enabled}
                                onCheckedChange={(enabled) =>
                                  void updateItem({ id: doc.id, enabled })
                                }
                              />
                              <Button
                                size="icon"
                                variant="ghost"
                                onClick={() => void deleteItem(doc.id)}
                                className="text-muted-foreground hover:text-danger"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </Button>
                            </div>
                          </div>
                        ))
                      : preSessionDraft.supportingDocuments.map((doc) => (
                          <div
                            key={doc.id}
                            className="flex items-center justify-between gap-3 px-3 py-2"
                          >
                            <div className="flex min-w-0 items-center gap-2">
                              <FileText className="h-3.5 w-3.5 shrink-0 text-accent" />
                              <div className="min-w-0">
                                <p className="truncate text-xs font-medium">{doc.title}</p>
                                <p className="text-[10px] text-muted-foreground font-mono">
                                  {doc.content.length.toLocaleString()} chars
                                </p>
                              </div>
                            </div>
                            <Button
                              size="icon"
                              variant="ghost"
                              onClick={() => removeDraftSupportingDocument(doc.id)}
                              className="text-muted-foreground hover:text-danger"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          </div>
                        ))}
                  </div>
                )}
              </div>
            </TabsContent>
          </Tabs>
        </div>
      </div>
    </div>
  )
}

interface SessionTextSectionProps {
  label: string
  description: string
  placeholder: string
  rows: number
  value: string
  onChange: (value: string) => void
  onSaveActive?: (value: string) => Promise<void>
  onUploadParsed?: (result: ParsedDocumentResult) => Promise<void>
}

function SessionTextSection({
  label,
  description,
  placeholder,
  rows,
  value,
  onChange,
  onSaveActive,
  onUploadParsed
}: SessionTextSectionProps) {
  const [activeDraftOverride, setActiveDraftOverride] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [savedFlag, setSavedFlag] = useState(false)

  const displayed = onSaveActive ? (activeDraftOverride ?? value) : value
  const dirty = onSaveActive ? activeDraftOverride !== null && activeDraftOverride !== value : false

  const handleSave = async () => {
    if (!onSaveActive) return
    setSaving(true)
    try {
      await onSaveActive(displayed)
      setActiveDraftOverride(null)
      setSavedFlag(true)
      window.setTimeout(() => setSavedFlag(false), 1500)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="rounded-xl border border-border/80 bg-surface p-5 shadow-[var(--shadow-card)] space-y-2.5">
      <div>
        <h2 className="text-xs font-semibold text-foreground">{label}</h2>
        <p className="mt-0.5 text-[11px] text-muted-foreground">{description}</p>
      </div>

      {onUploadParsed && (
        <DocumentDropzone
          label={`Upload ${label.toLowerCase()} (PDF, DOCX, or TXT)`}
          onParsed={onUploadParsed}
          compact
        />
      )}

      <Textarea
        rows={rows}
        value={displayed}
        placeholder={placeholder}
        onChange={(e) => {
          if (onSaveActive) {
            setActiveDraftOverride(e.target.value)
          } else {
            onChange(e.target.value)
          }
        }}
      />

      <div className="flex items-center justify-between gap-2">
        <span className="text-[10px] text-muted-foreground font-mono">
          {displayed.trim().length.toLocaleString()} chars
        </span>
        {onSaveActive && (
          <Button
            size="sm"
            variant={dirty ? 'default' : 'secondary'}
            disabled={saving || (!dirty && !savedFlag)}
            onClick={() => void handleSave()}
          >
            {savedFlag ? (
              <>
                <Check className="h-3 w-3" />
                Saved
              </>
            ) : saving ? (
              'Saving…'
            ) : (
              'Save'
            )}
          </Button>
        )}
      </div>
    </div>
  )
}
