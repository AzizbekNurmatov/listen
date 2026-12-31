import { useEffect, useState } from 'react'
import { Check, FileText, Mic, MonitorSpeaker, Pencil, Trash2, X } from 'lucide-react'
import { formatDateTime, formatDurationMs } from '@shared/utils/format'
import { SPEAKER_LABEL } from '@shared/types/transcript'
import type { SessionRecord } from '@shared/types/session'
import { cn } from '@/lib/utils'
import { useSessionStore } from '@/stores/useSessionStore'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'

function statusVariant(status: SessionRecord['status']) {
  switch (status) {
    case 'active':
      return 'success' as const
    case 'paused':
      return 'warning' as const
    case 'error':
      return 'danger' as const
    default:
      return 'neutral' as const
  }
}

export function SessionHistoryView() {
  const sessions = useSessionStore((s) => s.sessions)
  const selectedSessionId = useSessionStore((s) => s.selectedSessionId)
  const selectedDetail = useSessionStore((s) => s.selectedDetail)
  const loadingDetail = useSessionStore((s) => s.loadingDetail)
  const selectSession = useSessionStore((s) => s.selectSession)
  const renameSession = useSessionStore((s) => s.renameSession)
  const deleteSession = useSessionStore((s) => s.deleteSession)

  const [editingId, setEditingId] = useState<string | null>(null)
  const [titleDraft, setTitleDraft] = useState('')
  const [deleteTarget, setDeleteTarget] = useState<SessionRecord | null>(null)
  const [deleting, setDeleting] = useState(false)

  useEffect(() => {
    if (!selectedSessionId && sessions.length > 0) {
      void selectSession(sessions[0].id)
    }
  }, [sessions, selectedSessionId, selectSession])

  const beginRename = (session: SessionRecord) => {
    setEditingId(session.id)
    setTitleDraft(session.title)
  }

  const commitRename = async () => {
    if (!editingId) return
    const trimmed = titleDraft.trim()
    const targetId = editingId
    setEditingId(null)
    if (!trimmed) return
    await renameSession(targetId, trimmed)
  }

  const confirmDelete = async () => {
    if (!deleteTarget) return
    setDeleting(true)
    try {
      await deleteSession(deleteTarget.id)
      setDeleteTarget(null)
    } finally {
      setDeleting(false)
    }
  }

  return (
    <div className="flex min-h-0 flex-1 gap-3.5 overflow-hidden">
      {/* Floating Sessions List Pane */}
      <aside className="flex w-[310px] shrink-0 flex-col overflow-hidden rounded-[24px] glass-panel">
        <div className="flex h-13 shrink-0 items-center justify-between border-b border-border/60 px-5">
          <h1 className="text-[14px] font-semibold tracking-tight">Session History</h1>
          <span className="glass-pill rounded-full px-2.5 py-0.5 font-mono text-[10.5px] text-muted-foreground tabular-nums">
            {sessions.length}
          </span>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto p-3 space-y-1.5">
          {sessions.length === 0 ? (
            <div className="p-6 text-center text-xs text-muted-foreground">
              No saved sessions yet. Completed sessions appear here automatically.
            </div>
          ) : (
            sessions.map((session) => {
              const selected = session.id === selectedSessionId
              const isEditing = editingId === session.id

              return (
                <div
                  key={session.id}
                  onClick={() => {
                    if (!isEditing) void selectSession(session.id)
                  }}
                  className={cn(
                    'group rounded-2xl px-3.5 py-3 transition-all cursor-pointer',
                    selected
                      ? 'nav-item-active'
                      : 'border border-transparent hover:bg-surface-hover/65'
                  )}
                >
                  <div className="flex items-start justify-between gap-2">
                    {isEditing ? (
                      <div
                        className="flex flex-1 items-center gap-1"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <Input
                          autoFocus
                          value={titleDraft}
                          onChange={(e) => setTitleDraft(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') void commitRename()
                            if (e.key === 'Escape') setEditingId(null)
                          }}
                          className="h-6 text-xs"
                        />
                        <Button size="icon" variant="ghost" onClick={() => void commitRename()}>
                          <Check className="h-3 w-3 text-success" />
                        </Button>
                        <Button size="icon" variant="ghost" onClick={() => setEditingId(null)}>
                          <X className="h-3 w-3" />
                        </Button>
                      </div>
                    ) : (
                      <p className="truncate text-xs font-medium text-foreground">
                        {session.title}
                      </p>
                    )}

                    {!isEditing && (
                      <div className="flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100">
                        <button
                          type="button"
                          aria-label="Rename session"
                          onClick={(e) => {
                            e.stopPropagation()
                            beginRename(session)
                          }}
                          className="rounded p-1 text-muted-foreground hover:bg-surface hover:text-foreground cursor-pointer"
                        >
                          <Pencil className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          aria-label="Delete session"
                          onClick={(e) => {
                            e.stopPropagation()
                            setDeleteTarget(session)
                          }}
                          className="rounded p-1 text-muted-foreground hover:bg-danger-muted hover:text-danger cursor-pointer"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    )}
                  </div>

                  <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
                    <span className="truncate">{formatDateTime(session.startedAt)}</span>
                    <span className="font-mono tabular-nums shrink-0">
                      {formatDurationMs(session.durationMs)}
                    </span>
                  </div>

                  <div className="mt-2 flex items-center gap-1.5">
                    <Badge variant={statusVariant(session.status)}>{session.status}</Badge>
                    {session.mode === 'mock' && <Badge variant="warning">Mock</Badge>}
                    <span className="ml-auto text-[10px] text-muted-foreground font-mono">
                      {session.retainTranscripts
                        ? `${session.transcriptCount} entries`
                        : 'Not retained'}
                    </span>
                  </div>
                </div>
              )
            })
          )}
        </div>
      </aside>

      {/* Floating Session Detail Pane */}
      <section className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-[24px] glass-panel">
        {!selectedDetail ? (
          <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
            <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl glass-card ring-4 ring-accent/10">
              <FileText className="h-6 w-6 text-muted-foreground" />
            </div>
            <p className="text-sm font-semibold tracking-tight text-foreground">
              {loadingDetail ? 'Loading session…' : 'Select a session to inspect its transcript'}
            </p>
          </div>
        ) : (
          <>
            <header className="flex h-13 shrink-0 items-center justify-between gap-3 border-b border-border/60 px-5">
              <div className="flex min-w-0 items-center gap-2">
                <h2 className="truncate text-[14px] font-semibold tracking-tight">
                  {selectedDetail.session.title}
                </h2>
                <Badge variant={statusVariant(selectedDetail.session.status)}>
                  {selectedDetail.session.status}
                </Badge>
                {selectedDetail.session.mode === 'mock' && <Badge variant="warning">Mock</Badge>}
                {selectedDetail.session.mode === 'manual' && <Badge variant="accent">Manual</Badge>}
                {selectedDetail.contextMetadata?.companyName && (
                  <Badge variant="neutral">
                    {selectedDetail.contextMetadata.companyName}
                  </Badge>
                )}
              </div>
              <div className="flex shrink-0 items-center gap-3 text-[11px] text-muted-foreground">
                <span>{formatDateTime(selectedDetail.session.startedAt)}</span>
                <span className="font-mono tabular-nums">
                  {formatDurationMs(selectedDetail.session.durationMs)}
                </span>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => beginRename(selectedDetail.session)}
                >
                  <Pencil className="h-3 w-3" />
                  Rename
                </Button>
                <Button
                  size="sm"
                  variant="danger"
                  onClick={() => setDeleteTarget(selectedDetail.session)}
                >
                  <Trash2 className="h-3 w-3" />
                  Delete
                </Button>
              </div>
            </header>

            <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">
              <Tabs defaultValue="transcript" className="mx-auto max-w-3xl">
                <TabsList className="mb-1">
                  <TabsTrigger value="transcript">
                    Transcript ({selectedDetail.transcripts.length})
                  </TabsTrigger>
                  <TabsTrigger value="answers">
                    Generated Answers ({selectedDetail.answers?.length ?? 0})
                  </TabsTrigger>
                </TabsList>

                <TabsContent value="transcript">
                  {selectedDetail.transcripts.length === 0 ? (
                    <div className="flex flex-col items-center justify-center py-12 text-center max-w-sm mx-auto">
                      <p className="text-xs font-medium text-foreground">No transcript saved</p>
                      <p className="mt-1 text-[11px] text-muted-foreground">
                        {selectedDetail.session.retainTranscripts
                          ? 'This session did not record any finalized transcript entries.'
                          : 'Transcript retention was disabled for this session.'}
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {selectedDetail.transcripts.map((entry) => {
                        const isSelf = entry.source === 'microphone'
                        const SpeakerIcon = isSelf ? Mic : MonitorSpeaker
                        return (
                          <div
                            key={entry.id}
                            className={cn(
                              'rounded-[18px] border border-l-[3.5px] px-4 py-3.5 transition-all',
                              isSelf
                                ? 'border-accent/20 border-l-accent transcript-card-self'
                                : 'border-interviewer/20 border-l-interviewer transcript-card-interviewer',
                              entry.isUtteranceEnd && 'mb-3.5'
                            )}
                          >
                            <div className="mb-2 flex items-center gap-2">
                              <Badge
                                variant={isSelf ? 'accent' : 'interviewer'}
                                className={cn(
                                  'gap-1.5 px-2.5 py-0.5 text-[11px] font-semibold tracking-tight',
                                  isSelf ? 'border-accent/35 text-accent-hover' : 'border-interviewer/35'
                                )}
                              >
                                <SpeakerIcon className="h-3 w-3 shrink-0" aria-hidden="true" />
                                <span>{SPEAKER_LABEL[entry.speaker]}</span>
                              </Badge>
                              <span className="rounded-full bg-muted/65 px-2 py-0.5 font-mono text-[10px] tabular-nums text-muted-foreground">
                                {formatDurationMs(entry.startTimeMs)}
                              </span>
                              {entry.isUtteranceEnd && (
                                <span className="ml-auto text-[10px] text-muted-foreground/60">
                                  turn end
                                </span>
                              )}
                            </div>
                            <p className="text-[13.5px] leading-[1.62] text-foreground">
                              {entry.text}
                            </p>
                          </div>
                        )
                      })}
                    </div>
                  )}
                </TabsContent>

                <TabsContent value="answers">
                  {!selectedDetail.answers || selectedDetail.answers.length === 0 ? (
                    <div className="flex flex-col items-center justify-center py-12 text-center max-w-sm mx-auto">
                      <p className="text-xs font-medium text-foreground">No answers generated</p>
                      <p className="mt-1 text-[11px] text-muted-foreground">
                        Answers generated during this session will appear here.
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {selectedDetail.answers.map((ans) => (
                        <div
                          key={ans.id}
                          className="rounded-[20px] glass-card p-4.5 space-y-2"
                        >
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Badge variant="accent" className="capitalize">
                              {ans.answerLength}
                            </Badge>
                            {ans.isMock && <Badge variant="warning">Mock AI</Badge>}
                            {ans.isPartial && <Badge variant="warning">Partial</Badge>}
                            <span className="ml-auto text-[10px] text-muted-foreground font-mono">
                              {formatDateTime(ans.createdAt)}
                            </span>
                          </div>
                          <p className="text-[11px] font-medium text-muted-foreground">
                            Q: {ans.questionText}
                          </p>
                          <p className="text-[13px] leading-relaxed text-foreground whitespace-pre-wrap">
                            {ans.answerText || '(No text generated)'}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </TabsContent>
              </Tabs>
            </div>
          </>
        )}
      </section>

      <Dialog open={deleteTarget !== null} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Delete session?</DialogTitle>
            <DialogDescription>
              This permanently removes &ldquo;{deleteTarget?.title}&rdquo; and all associated
              transcript entries from your local database.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="secondary" onClick={() => setDeleteTarget(null)} disabled={deleting}>
              Cancel
            </Button>
            <Button variant="dangerSolid" onClick={() => void confirmDelete()} disabled={deleting}>
              {deleting ? 'Deleting…' : 'Delete Session'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
