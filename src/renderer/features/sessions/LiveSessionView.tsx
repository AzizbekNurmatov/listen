import { useEffect, useState } from 'react'
import {
  Activity,
  ChevronDown,
  ChevronUp,
  CircleStop,
  Mic,
  MonitorSpeaker,
  PanelRightClose,
  PanelRightOpen,
  Pause,
  Pencil,
  Play,
  Radio,
  Sparkles,
  Wifi,
  AlertCircle
} from 'lucide-react'
import { formatDurationMs } from '@shared/utils/format'
import type { SessionStatus } from '@shared/types/session'
import type { TranscriptionConnectionState } from '@shared/types/transcript'
import { cn } from '@/lib/utils'
import { useAppStore } from '@/stores/useAppStore'
import { useSessionStore } from '@/stores/useSessionStore'
import { useSettingsStore } from '@/stores/useSettingsStore'
import { useTranscriptStore } from '@/stores/useTranscriptStore'
import { useAudioStore } from '@/stores/useAudioStore'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { StartSessionDialog } from './StartSessionDialog'

function sessionStatusBadge(status: SessionStatus) {
  switch (status) {
    case 'active':
      return { variant: 'success' as const, label: 'Active' }
    case 'starting':
      return { variant: 'accent' as const, label: 'Starting' }
    case 'paused':
      return { variant: 'warning' as const, label: 'Paused' }
    case 'ending':
      return { variant: 'neutral' as const, label: 'Ending' }
    case 'completed':
      return { variant: 'neutral' as const, label: 'Completed' }
    case 'error':
      return { variant: 'danger' as const, label: 'Error' }
    default:
      return { variant: 'neutral' as const, label: 'Idle' }
  }
}

function connectionDotClass(state: TranscriptionConnectionState): string {
  switch (state) {
    case 'connected':
      return 'bg-success'
    case 'connecting':
    case 'reconnecting':
      return 'bg-warning animate-pulse'
    case 'error':
      return 'bg-danger'
    default:
      return 'bg-muted-foreground/40'
  }
}

function MiniLevelBar({ level, active }: { level: number; active: boolean }) {
  const widthPct = Math.min(100, Math.round(level * 100))
  return (
    <div className="h-1.5 w-14 overflow-hidden rounded-full bg-muted">
      <div
        className={cn(
          'h-full rounded-full transition-[width] duration-75',
          active ? 'bg-accent' : 'bg-muted-foreground/30'
        )}
        style={{ width: `${widthPct}%` }}
      />
    </div>
  )
}

export function LiveSessionView() {
  const activeSession = useSessionStore((s) => s.activeSession)
  const actionError = useSessionStore((s) => s.actionError)
  const pauseSession = useSessionStore((s) => s.pauseSession)
  const resumeSession = useSessionStore((s) => s.resumeSession)
  const endSession = useSessionStore((s) => s.endSession)
  const renameSession = useSessionStore((s) => s.renameSession)

  const settings = useSettingsStore((s) => s.settings)
  const credentialStatus = useSettingsStore((s) => s.credentialStatus)

  const entries = useTranscriptStore((s) => s.entries)
  const interims = useTranscriptStore((s) => s.interims)
  const transcriptionStatuses = useTranscriptStore((s) => s.statuses)
  const audioSnapshots = useAudioStore((s) => s.snapshots)

  const assistantPanelOpen = useAppStore((s) => s.assistantPanelOpen)
  const setAssistantPanelOpen = useAppStore((s) => s.setAssistantPanelOpen)
  const sessionInfoExpanded = useAppStore((s) => s.sessionInfoExpanded)
  const setSessionInfoExpanded = useAppStore((s) => s.setSessionInfoExpanded)
  const openSettingsTab = useAppStore((s) => s.openSettingsTab)

  const [startDialogOpen, setStartDialogOpen] = useState(false)
  const [editingTitle, setEditingTitle] = useState(false)
  const [titleDraft, setTitleDraft] = useState('')
  const [tickNow, setTickNow] = useState<{ sessionId: string | null; anchorElapsed: number; offset: number }>({
    sessionId: null,
    anchorElapsed: 0,
    offset: 0
  })

  useEffect(() => {
    if (activeSession.status !== 'active') return

    const sessionId = activeSession.sessionId
    const anchorElapsed = activeSession.elapsedMs
    const anchorTime = Date.now()
    const timer = window.setInterval(() => {
      setTickNow({ sessionId, anchorElapsed, offset: Date.now() - anchorTime })
    }, 250)

    return () => window.clearInterval(timer)
  }, [activeSession.elapsedMs, activeSession.status, activeSession.sessionId])

  const displayElapsedMs =
    activeSession.status === 'active' &&
    tickNow.sessionId === activeSession.sessionId &&
    tickNow.anchorElapsed === activeSession.elapsedMs
      ? activeSession.elapsedMs + tickNow.offset
      : activeSession.elapsedMs

  const statusMeta = sessionStatusBadge(activeSession.status)
  const isIdleOrEnded =
    activeSession.status === 'idle' ||
    activeSession.status === 'completed' ||
    activeSession.status === 'error'
  const isActive = activeSession.status === 'active'
  const isPaused = activeSession.status === 'paused'
  const isBusy = activeSession.status === 'starting' || activeSession.status === 'ending'

  const micStatus = audioSnapshots.microphone
  const sysStatus = audioSnapshots.system
  const micTx = transcriptionStatuses.microphone
  const sysTx = transcriptionStatuses.system

  const anyTxConnected = micTx.state === 'connected' || sysTx.state === 'connected'
  const anyTxError = micTx.state === 'error' || sysTx.state === 'error'
  const deepgramLabel = settings.mockTranscriptionMode
    ? 'Mock Mode'
    : anyTxConnected
      ? 'Connected'
      : anyTxError
        ? 'Error'
        : micTx.state === 'connecting' || sysTx.state === 'connecting'
          ? 'Connecting'
          : micTx.state === 'reconnecting' || sysTx.state === 'reconnecting'
            ? 'Reconnecting'
            : credentialStatus.hasApiKey
              ? 'Ready'
              : 'No API Key'

  const beginEditTitle = () => {
    if (!activeSession.sessionId) return
    setTitleDraft(activeSession.title)
    setEditingTitle(true)
  }

  const commitTitle = async () => {
    const trimmed = titleDraft.trim()
    setEditingTitle(false)
    if (!activeSession.sessionId || !trimmed || trimmed === activeSession.title) return
    await renameSession(activeSession.sessionId, trimmed)
  }

  const combinedError = actionError ?? activeSession.errorMessage

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      {/* Session Header */}
      <div className="flex h-12 shrink-0 items-center justify-between gap-3 border-b border-border bg-surface/60 px-4">
        <div className="flex min-w-0 items-center gap-2.5">
          {editingTitle ? (
            <Input
              autoFocus
              value={titleDraft}
              onChange={(e) => setTitleDraft(e.target.value)}
              onBlur={() => void commitTitle()}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void commitTitle()
                if (e.key === 'Escape') setEditingTitle(false)
              }}
              className="h-7 w-64 text-xs"
            />
          ) : (
            <button
              type="button"
              onClick={beginEditTitle}
              disabled={!activeSession.sessionId}
              className="group flex min-w-0 items-center gap-1.5 text-left disabled:cursor-default cursor-pointer"
              title={activeSession.sessionId ? 'Rename session' : undefined}
            >
              <h1 className="truncate text-[13px] font-semibold tracking-tight text-foreground">
                {activeSession.sessionId ? activeSession.title : 'Ready to start a session'}
              </h1>
              {activeSession.sessionId && (
                <Pencil className="h-3 w-3 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100" />
              )}
            </button>
          )}

          <Badge variant={statusMeta.variant}>{statusMeta.label}</Badge>
          {activeSession.mode === 'mock' && activeSession.sessionId && (
            <Badge variant="warning">Mock</Badge>
          )}

          <span className="font-mono text-xs tabular-nums text-muted-foreground">
            {formatDurationMs(displayElapsedMs)}
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {isIdleOrEnded && (
            <Button size="sm" onClick={() => setStartDialogOpen(true)}>
              <Play className="h-3 w-3" />
              Start Session
            </Button>
          )}

          {(isActive || activeSession.status === 'starting') && (
            <Button size="sm" variant="secondary" onClick={() => void pauseSession()}>
              <Pause className="h-3 w-3" />
              Pause
            </Button>
          )}

          {isPaused && (
            <Button size="sm" onClick={() => void resumeSession()}>
              <Play className="h-3 w-3" />
              Resume
            </Button>
          )}

          {!isIdleOrEnded && (
            <Button
              size="sm"
              variant="danger"
              disabled={activeSession.status === 'ending'}
              onClick={() => void endSession()}
            >
              <CircleStop className="h-3 w-3" />
              End Session
            </Button>
          )}

          <Button
            size="icon"
            variant="ghost"
            onClick={() => setSessionInfoExpanded(!sessionInfoExpanded)}
            title={sessionInfoExpanded ? 'Collapse status bar' : 'Expand status bar'}
          >
            {sessionInfoExpanded ? (
              <ChevronUp className="h-3.5 w-3.5" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" />
            )}
          </Button>

          <Button
            size="icon"
            variant="ghost"
            onClick={() => setAssistantPanelOpen(!assistantPanelOpen)}
            title={assistantPanelOpen ? 'Hide assistant panel' : 'Show assistant panel'}
          >
            {assistantPanelOpen ? (
              <PanelRightClose className="h-3.5 w-3.5" />
            ) : (
              <PanelRightOpen className="h-3.5 w-3.5" />
            )}
          </Button>
        </div>
      </div>

      {/* Collapsible Source Status Bar */}
      {sessionInfoExpanded && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-surface/35 px-4 py-2 text-[11px]">
          <div className="flex flex-wrap items-center gap-4">
            <div className="flex items-center gap-2">
              <Mic className="h-3.5 w-3.5 text-accent" />
              <span className="text-muted-foreground">Mic:</span>
              <span className="font-medium capitalize text-foreground">{micStatus.status}</span>
              <MiniLevelBar level={micStatus.levelRms} active={micStatus.status === 'active'} />
            </div>

            <div className="h-3.5 w-px bg-border" />

            <div className="flex items-center gap-2">
              <MonitorSpeaker className="h-3.5 w-3.5 text-muted-foreground" />
              <span className="text-muted-foreground">System:</span>
              <span className="font-medium capitalize text-foreground">{sysStatus.status}</span>
              <MiniLevelBar level={sysStatus.levelRms} active={sysStatus.status === 'active'} />
            </div>

            <div className="h-3.5 w-px bg-border" />

            <div className="flex items-center gap-1.5">
              <Wifi className="h-3.5 w-3.5 text-muted-foreground" />
              <span className="text-muted-foreground">Deepgram:</span>
              <span
                className={cn(
                  'h-1.5 w-1.5 rounded-full',
                  settings.mockTranscriptionMode
                    ? 'bg-warning'
                    : connectionDotClass(anyTxConnected ? 'connected' : anyTxError ? 'error' : micTx.state)
                )}
              />
              <span className="font-medium text-foreground">{deepgramLabel}</span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => openSettingsTab('audio')}
            className="flex items-center gap-1 text-[11px] text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
          >
            <Activity className="h-3 w-3" />
            Audio Diagnostics
          </button>
        </div>
      )}

      {/* Error Banner */}
      {combinedError && (
        <div className="flex items-center gap-2 border-b border-danger/30 bg-danger-muted px-4 py-2 text-xs text-danger">
          <AlertCircle className="h-3.5 w-3.5 shrink-0" />
          <span className="flex-1">{combinedError}</span>
        </div>
      )}

      {/* Workspace Split: Transcript + Future Assistant Panel */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* Live Transcript Pane */}
        <section className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
          <div className="flex h-8 shrink-0 items-center justify-between border-b border-border px-4 text-[11px] text-muted-foreground">
            <span className="font-medium text-foreground/90">Live Transcript</span>
            <span className="font-mono tabular-nums">
              {entries.length} {entries.length === 1 ? 'entry' : 'entries'}
            </span>
          </div>

          <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-4 py-4">
            {entries.length === 0 && !interims.system && !interims.microphone ? (
              <div className="flex flex-1 flex-col items-center justify-center text-center max-w-sm mx-auto">
                <div className="mb-3 flex h-9 w-9 items-center justify-center rounded-md border border-border bg-surface-elevated">
                  <Radio className="h-4 w-4 text-muted-foreground" />
                </div>
                <p className="text-xs font-medium text-foreground">
                  {isBusy
                    ? 'Connecting transcription streams…'
                    : isActive
                      ? 'Listening for speech'
                      : isPaused
                        ? 'Session paused'
                        : 'No transcript yet'}
                </p>
                <p className="mt-1 text-[11px] text-muted-foreground leading-relaxed">
                  {isIdleOrEnded
                    ? 'Start a session to capture microphone and system audio and view real-time transcripts here.'
                    : 'Interviewer audio (system playback) and your microphone will appear chronologically as speech is detected.'}
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {entries.map((entry) => (
                  <div key={entry.id} className="text-xs">
                    <span className="font-medium text-foreground">{entry.speaker}:</span>{' '}
                    <span className="text-muted-foreground">{entry.text}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* Reserved Future AI Assistant Panel (Phase 03+) */}
        {assistantPanelOpen && (
          <aside className="hidden md:flex w-[320px] lg:w-[360px] shrink-0 flex-col border-l border-border bg-surface/40">
            <div className="flex h-8 shrink-0 items-center gap-1.5 border-b border-border px-4 text-[11px]">
              <Sparkles className="h-3.5 w-3.5 text-muted-foreground" />
              <span className="font-medium text-foreground/80">Assistant</span>
              <Badge variant="neutral" className="ml-auto">
                Phase 03
              </Badge>
            </div>
            <div className="flex flex-1 flex-col items-center justify-center p-6 text-center">
              <p className="text-xs font-medium text-muted-foreground">
                Reserved for AI response assistance
              </p>
              <p className="mt-1.5 text-[11px] leading-relaxed text-muted-foreground/75">
                This workspace area is reserved for context-aware conversation suggestions, resume
                &amp; job description grounding, and rolling summaries in Phase 03.
              </p>
            </div>
          </aside>
        )}
      </div>

      <StartSessionDialog open={startDialogOpen} onOpenChange={setStartDialogOpen} />
    </div>
  )
}
