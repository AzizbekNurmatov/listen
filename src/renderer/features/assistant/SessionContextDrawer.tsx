import { useState } from 'react'
import { Check, FileText, Layers, Pencil, Plus, Trash2, X } from 'lucide-react'
import {
  INTERVIEW_TYPES,
  LIVE_CONTEXT_KIND_META,
  type LiveContextKind,
  type ParsedDocumentResult
} from '@shared/types/context'
import { useAppStore } from '@/stores/useAppStore'
import { useAssistantStore } from '@/stores/useAssistantStore'
import { useContextStore } from '@/stores/useContextStore'
import { useSessionStore } from '@/stores/useSessionStore'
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
import { DocumentDropzone } from '@/features/context/DocumentDropzone'

const LIVE_KINDS = Object.keys(LIVE_CONTEXT_KIND_META) as LiveContextKind[]

export function SessionContextDrawer() {
  const open = useAssistantStore((s) => s.contextDrawerOpen)
  const tab = useAssistantStore((s) => s.contextDrawerTab)
  const setContextDrawerOpen = useAssistantStore((s) => s.setContextDrawerOpen)
  const setActiveView = useAppStore((s) => s.setActiveView)

  const activeSession = useSessionStore((s) => s.activeSession)
  const sessionId = activeSession.sessionId
  const isSessionOpen =
    sessionId !== null &&
    (activeSession.status === 'active' ||
      activeSession.status === 'paused' ||
      activeSession.status === 'starting')

  const persistentItems = useContextStore((s) => s.persistentItems)
  const sessionBundle = useContextStore((s) => s.sessionBundle)
  const createItem = useContextStore((s) => s.createItem)
  const updateItem = useContextStore((s) => s.updateItem)
  const deleteItem = useContextStore((s) => s.deleteItem)
  const upsertSessionMetadata = useContextStore((s) => s.upsertSessionMetadata)

  const [liveKind, setLiveKind] = useState<LiveContextKind>('live_detail')
  const [liveTitle, setLiveTitle] = useState('')
  const [liveContent, setLiveContent] = useState('')
  const [editingLiveId, setEditingLiveId] = useState<string | null>(null)
  const [editingLiveContent, setEditingLiveContent] = useState('')

  const [jdDraftOverride, setJdDraftOverride] = useState<string | null>(null)
  const [prepDraftOverride, setPrepDraftOverride] = useState<string | null>(null)
  const [instDraftOverride, setInstDraftOverride] = useState<string | null>(null)

  if (!open) return null

  const liveItems = sessionBundle?.liveItems ?? []
  const jdItem = sessionBundle?.sessionItems.find((i) => i.kind === 'job_description') ?? null
  const prepItem = sessionBundle?.sessionItems.find((i) => i.kind === 'preparation_notes') ?? null
  const instItem =
    sessionBundle?.sessionItems.find((i) => i.kind === 'session_instructions') ?? null
  const sessionDocs =
    sessionBundle?.sessionItems.filter((i) => i.kind === 'supporting_document') ?? []

  const jdValue = jdDraftOverride ?? jdItem?.content ?? ''
  const prepValue = prepDraftOverride ?? prepItem?.content ?? ''
  const instValue = instDraftOverride ?? instItem?.content ?? ''

  const handleAddLiveItem = async () => {
    if (!sessionId || !liveContent.trim()) return
    await createItem({
      category: 'live',
      kind: liveKind,
      sessionId,
      title: liveTitle.trim() || LIVE_CONTEXT_KIND_META[liveKind].label,
      content: liveContent.trim(),
      source: 'manual',
      enabled: true
    })
    setLiveTitle('')
    setLiveContent('')
  }

  const handleSaveLiveEdit = async (id: string) => {
    if (!editingLiveContent.trim()) return
    await updateItem({ id, content: editingLiveContent.trim() })
    setEditingLiveId(null)
    setEditingLiveContent('')
  }

  const saveSingletonSessionItem = async (
    kind: 'job_description' | 'preparation_notes' | 'session_instructions',
    title: string,
    existingId: string | null,
    value: string,
    resetOverride: () => void
  ) => {
    if (!sessionId) return
    const trimmed = value.trim()
    if (!trimmed) {
      if (existingId) await deleteItem(existingId)
      resetOverride()
      return
    }
    if (existingId) {
      await updateItem({ id: existingId, content: trimmed })
    } else {
      await createItem({
        category: 'session',
        kind,
        sessionId,
        title,
        content: trimmed,
        source: 'manual',
        enabled: true
      })
    }
    resetOverride()
  }

  const handleUploadSessionDoc = async (result: ParsedDocumentResult) => {
    if (!sessionId) return
    await createItem({
      category: 'session',
      kind: 'supporting_document',
      sessionId,
      title: result.suggestedTitle,
      content: result.text,
      source: 'document_upload',
      documentMeta: result.metadata,
      enabled: true
    })
  }

  return (
    <div className="fixed inset-y-[40px] right-0 z-40 flex w-full max-w-[420px] flex-col border-l border-border-strong surface-glass shadow-[var(--shadow-elevated)]">
      <div className="flex h-[52px] shrink-0 items-center justify-between border-b border-border/70 px-5">
        <div className="flex items-center gap-2">
          <Layers className="h-3.5 w-3.5 text-accent" />
          <h2 className="text-xs font-semibold">Interview Context</h2>
        </div>
        <Button size="icon" variant="ghost" onClick={() => setContextDrawerOpen(false)}>
          <X className="h-3.5 w-3.5" />
        </Button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-4">
        <Tabs
          value={tab}
          onValueChange={(value) =>
            setContextDrawerOpen(true, value as 'live' | 'session' | 'persistent')
          }
        >
          <TabsList className="w-full grid grid-cols-3">
            <TabsTrigger value="live">Live ({liveItems.length})</TabsTrigger>
            <TabsTrigger value="session">Session</TabsTrigger>
            <TabsTrigger value="persistent">Persistent</TabsTrigger>
          </TabsList>

          {/* LIVE CONTEXT TAB */}
          <TabsContent value="live" className="space-y-3 mt-3">
            {!isSessionOpen ? (
              <div className="rounded-xl border border-border bg-surface-elevated/60 p-4 text-center text-[11px] text-muted-foreground">
                Start a session to add live clarifications, requirements, corrections, or temporary
                instructions.
              </div>
            ) : (
              <>
                <div className="rounded-xl border border-border bg-surface/80 p-3 shadow-[var(--shadow-control)] space-y-2">
                  <p className="text-[11px] font-medium text-foreground">Add live context</p>
                  <Select
                    value={liveKind}
                    onValueChange={(value) => setLiveKind(value as LiveContextKind)}
                  >
                    <SelectTrigger className="h-8 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {LIVE_KINDS.map((kind) => (
                        <SelectItem key={kind} value={kind}>
                          {LIVE_CONTEXT_KIND_META[kind].label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Input
                    placeholder="Short label (optional)"
                    value={liveTitle}
                    onChange={(e) => setLiveTitle(e.target.value)}
                  />
                  <Textarea
                    rows={3}
                    placeholder={LIVE_CONTEXT_KIND_META[liveKind].placeholder}
                    value={liveContent}
                    onChange={(e) => setLiveContent(e.target.value)}
                  />
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] text-muted-foreground">
                      Applies immediately to the next answer.
                    </span>
                    <Button
                      size="sm"
                      disabled={!liveContent.trim()}
                      onClick={() => void handleAddLiveItem()}
                    >
                      <Plus className="h-3 w-3" />
                      Add
                    </Button>
                  </div>
                </div>

                {liveItems.length === 0 ? (
                  <p className="py-4 text-center text-[11px] text-muted-foreground">
                    No live notes added for this session yet.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {liveItems.map((item) => {
                      const isEditing = editingLiveId === item.id
                      return (
                        <div
                          key={item.id}
                          className="rounded-xl border border-border bg-surface/80 p-3 shadow-[var(--shadow-control)] space-y-1.5"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex min-w-0 items-center gap-1.5">
                              <Badge variant={item.enabled ? 'accent' : 'neutral'}>
                                {LIVE_CONTEXT_KIND_META[item.kind as LiveContextKind]?.label ??
                                  'Note'}
                              </Badge>
                              <span className="truncate text-[11px] font-medium text-foreground">
                                {item.title}
                              </span>
                            </div>
                            <div className="flex shrink-0 items-center gap-1">
                              <Switch
                                checked={item.enabled}
                                onCheckedChange={(enabled) =>
                                  void updateItem({ id: item.id, enabled })
                                }
                              />
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingLiveId(item.id)
                                  setEditingLiveContent(item.content)
                                }}
                                className="rounded p-1 text-muted-foreground hover:text-foreground cursor-pointer"
                                title="Edit live note"
                              >
                                <Pencil className="h-3 w-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() => void deleteItem(item.id)}
                                className="rounded p-1 text-muted-foreground hover:text-danger cursor-pointer"
                                title="Remove live note"
                              >
                                <Trash2 className="h-3 w-3" />
                              </button>
                            </div>
                          </div>

                          {isEditing ? (
                            <div className="space-y-1.5">
                              <Textarea
                                rows={2}
                                value={editingLiveContent}
                                onChange={(e) => setEditingLiveContent(e.target.value)}
                              />
                              <div className="flex justify-end gap-1">
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  onClick={() => setEditingLiveId(null)}
                                >
                                  Cancel
                                </Button>
                                <Button
                                  size="sm"
                                  onClick={() => void handleSaveLiveEdit(item.id)}
                                >
                                  <Check className="h-3 w-3" />
                                  Save
                                </Button>
                              </div>
                            </div>
                          ) : (
                            <p className="text-[11px] leading-relaxed text-muted-foreground whitespace-pre-wrap">
                              {item.content}
                            </p>
                          )}
                        </div>
                      )
                    })}
                  </div>
                )}
              </>
            )}
          </TabsContent>

          {/* SESSION CONTEXT TAB */}
          <TabsContent value="session" className="space-y-3 mt-3">
            {!isSessionOpen ? (
              <div className="rounded-xl border border-border bg-surface-elevated/60 p-4 text-center space-y-2">
                <p className="text-[11px] text-muted-foreground">
                  No active session. Prepare context for your next interview in the Context view.
                </p>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    setContextDrawerOpen(false)
                    setActiveView('context')
                  }}
                >
                  Open Context Prep
                </Button>
              </div>
            ) : (
              <>
                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <Label className="text-[10px]">Company</Label>
                    <Input
                      value={sessionBundle?.metadata.companyName ?? ''}
                      onChange={(e) =>
                        void upsertSessionMetadata({
                          sessionId,
                          companyName: e.target.value
                        })
                      }
                      placeholder="Optional"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-[10px]">Position</Label>
                    <Input
                      value={sessionBundle?.metadata.positionTitle ?? ''}
                      onChange={(e) =>
                        void upsertSessionMetadata({
                          sessionId,
                          positionTitle: e.target.value
                        })
                      }
                      placeholder="Optional"
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <Label className="text-[10px]">Interview type</Label>
                  <Select
                    value={sessionBundle?.metadata.interviewType || 'none'}
                    onValueChange={(value) =>
                      void upsertSessionMetadata({
                        sessionId,
                        interviewType: value === 'none' ? '' : value
                      })
                    }
                  >
                    <SelectTrigger className="h-8 text-xs">
                      <SelectValue />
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
                  <div className="flex items-center justify-between">
                    <Label className="text-[10px]">Job Description</Label>
                    {jdDraftOverride !== null && jdDraftOverride !== (jdItem?.content ?? '') && (
                      <Button
                        size="sm"
                        className="h-6 px-2 text-[10px]"
                        onClick={() =>
                          void saveSingletonSessionItem(
                            'job_description',
                            'Job Description',
                            jdItem?.id ?? null,
                            jdValue,
                            () => setJdDraftOverride(null)
                          )
                        }
                      >
                        Save
                      </Button>
                    )}
                  </div>
                  <Textarea
                    rows={4}
                    value={jdValue}
                    onChange={(e) => setJdDraftOverride(e.target.value)}
                    placeholder="Paste job description…"
                  />
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <Label className="text-[10px]">Preparation Notes</Label>
                    {prepDraftOverride !== null &&
                      prepDraftOverride !== (prepItem?.content ?? '') && (
                        <Button
                          size="sm"
                          className="h-6 px-2 text-[10px]"
                          onClick={() =>
                            void saveSingletonSessionItem(
                              'preparation_notes',
                              'Preparation Notes',
                              prepItem?.id ?? null,
                              prepValue,
                              () => setPrepDraftOverride(null)
                            )
                          }
                        >
                          Save
                        </Button>
                      )}
                  </div>
                  <Textarea
                    rows={3}
                    value={prepValue}
                    onChange={(e) => setPrepDraftOverride(e.target.value)}
                    placeholder="Talking points or key stories…"
                  />
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <Label className="text-[10px]">Session Instructions</Label>
                    {instDraftOverride !== null &&
                      instDraftOverride !== (instItem?.content ?? '') && (
                        <Button
                          size="sm"
                          className="h-6 px-2 text-[10px]"
                          onClick={() =>
                            void saveSingletonSessionItem(
                              'session_instructions',
                              'Session Instructions',
                              instItem?.id ?? null,
                              instValue,
                              () => setInstDraftOverride(null)
                            )
                          }
                        >
                          Save
                        </Button>
                      )}
                  </div>
                  <Textarea
                    rows={2}
                    value={instValue}
                    onChange={(e) => setInstDraftOverride(e.target.value)}
                    placeholder="Temporary guidance for this session…"
                  />
                </div>

                <div className="space-y-2 pt-1">
                  <Label className="text-[10px]">Supporting Documents</Label>
                  <DocumentDropzone
                    label="Add document to session"
                    onParsed={handleUploadSessionDoc}
                    compact
                  />
                  {sessionDocs.map((doc) => (
                    <div
                      key={doc.id}
                      className="flex items-center justify-between gap-2 rounded-xl border border-border bg-surface/80 px-3 py-2 shadow-[var(--shadow-control)]"
                    >
                      <div className="flex min-w-0 items-center gap-1.5">
                        <FileText className="h-3.5 w-3.5 shrink-0 text-accent" />
                        <span className="truncate text-[11px]">{doc.title}</span>
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        <Switch
                          checked={doc.enabled}
                          onCheckedChange={(enabled) => void updateItem({ id: doc.id, enabled })}
                        />
                        <button
                          type="button"
                          onClick={() => void deleteItem(doc.id)}
                          className="rounded p-1 text-muted-foreground hover:text-danger cursor-pointer"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </>
            )}
          </TabsContent>

          {/* PERSISTENT TAB */}
          <TabsContent value="persistent" className="space-y-3 mt-3">
            {persistentItems.length === 0 ? (
              <div className="rounded-xl border border-border bg-surface-elevated/60 p-4 text-center space-y-2">
                <p className="text-[11px] text-muted-foreground">
                  No persistent resume or instructions saved yet.
                </p>
              </div>
            ) : (
              <div className="space-y-2">
                {persistentItems.map((item) => (
                  <div
                    key={item.id}
                    className="rounded-xl border border-border bg-surface/80 p-3 shadow-[var(--shadow-control)] flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-xs font-medium text-foreground">{item.title}</p>
                      <p className="text-[10px] text-muted-foreground font-mono">
                        {item.content.length.toLocaleString()} chars
                      </p>
                    </div>
                    <Switch
                      checked={item.enabled}
                      onCheckedChange={(enabled) => void updateItem({ id: item.id, enabled })}
                    />
                  </div>
                ))}
              </div>
            )}

            <Button
              size="sm"
              variant="secondary"
              className="w-full"
              onClick={() => {
                setContextDrawerOpen(false)
                setActiveView('context')
              }}
            >
              Manage Full Persistent Profile
            </Button>
          </TabsContent>
        </Tabs>
      </div>
    </div>
  )
}
