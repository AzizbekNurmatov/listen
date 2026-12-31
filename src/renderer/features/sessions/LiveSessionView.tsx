import { useEffect, useState } from 'react'
import {
  Activity,
  AlertTriangle,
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
import { LiveTranscriptPanel } from '@/features/transcript/LiveTranscriptPanel'
import { AssistantPanel } from '@/features/assistant/AssistantPanel'
import { SessionContextDrawer } from '@/features/assistant/SessionContextDrawer'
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
  const openAiStatus = useSettingsStore((s) => s.openAiCredentialStatus)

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

  const micStatus = audioSnapshots.microphone
  const sysStatus = audioSnapshots.system
  const micTx = transcriptionStatuses.microphone
  const sysTx = transcriptionStatuses.system

  const anyTxConnected = micTx.state === 'connected' || sysTx.state === 'connected'
  const anyTxError = micTx.state === 'error' || sysTx.state === 'error'
  const anyTxReconnecting = micTx.state === 'reconnecting' || sysTx.state === 'reconnecting'
  const deepgramLabel =
    activeSession.mode === 'manual' && activeSession.sessionId
      ? 'Manual Only'
      : settings.mockTranscriptionMode
        ? 'Mock Mode'
        : anyTxConnected && anyTxError
          ? 'Degraded'
          : anyTxConnected
            ? 'Connected'
            : anyTxReconnecting
              ? 'Reconnecting'
              : anyTxError
                ? 'Error'
                : micTx.state === 'connecting' || sysTx.state === 'connecting'
                  ? 'Connecting'
                  : credentialStatus.hasApiKey
                    ? 'Ready'
                    : 'No API Key'

  const aiLabel = settings.mockAiMode
    ? 'Mock AI'
    : openAiStatus.hasApiKey
      ? settings.openaiModel
      : 'Not Configured'

  const sourceWarnings: string[] = []
  if (isActive || activeSession.status === 'starting') {
    if (micTx.error && micTx.state !== 'connected') {
      sourceWarnings.push(`Microphone: ${micTx.error}`)
    } else if (micStatus.error && micStatus.status !== 'active') {
      sourceWarnings.push(`Microphone: ${micStatus.error}`)
    } else if (micStatus.isSilentWarning && micStatus.status === 'active') {
      sourceWarnings.push('Microphone: No audio input detected.')
    }

    if (sysTx.error && sysTx.state !== 'connected') {
      sourceWarnings.push(`System audio: ${sysTx.error}`)
    } else if (sysStatus.error && sysStatus.status !== 'active') {
      sourceWarnings.push(`System audio: ${sysStatus.error}`)
    } else if (sysStatus.isSilentWarning && sysStatus.status === 'active') {
      sourceWarnings.push('System audio: No playback audio detected yet.')
    }
  }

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
    <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-hidden">
      {/* Floating Session Command Bar */}
      <div className="flex shrink-0 items-center justify-between gap-3 rounded-[20px] glass-panel px-4 py-2.5">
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
              className="h-7.5 w-64 text-xs"
            />
          ) : (
            <button
              type="button"
              onClick={beginEditTitle}
              disabled={!activeSession.sessionId}
              className="group flex min-w-0 items-center gap-1.5 text-left disabled:cursor-default cursor-pointer"
              title={activeSession.sessionId ? 'Rename session' : undefined}
            >
              <h1 className="truncate text-[14px] font-semibold tracking-tight text-foreground">
                {activeSession.sessionId ? activeSession.title : 'Ready to start a session'}
              </h1>
              {activeSession.sessionId && (
                <Pencil className="h-3 w-3 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100" />
              )}
            </button>
          )}

          <Badge variant={statusMeta.variant}>{statusMeta.label}</Badge>
          {activeSession.mode === 'mock' && activeSession.sessionId && (
            <Badge variant="warning">Mock Audio</Badge>
          )}
          {activeSession.mode === 'manual' && activeSession.sessionId && (
            <Badge variant="accent">Manual</Badge>
          )}

          <span className="glass-pill rounded-full px-2.5 py-0.5 font-mono text-[11px] tabular-nums text-muted-foreground">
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

      {/* Collapsible Floating Telemetry Pill Strip */}
      {sessionInfoExpanded && (
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 text-[11px]">
          <div className="flex flex-wrap items-center gap-2">
            <div className="glass-pill inline-flex items-center gap-2 rounded-full px-3 py-1.5">
              <Mic className="h-3.5 w-3.5 text-accent" />
              <span className="text-muted-foreground">Mic:</span>
              <span className="font-medium capitalize text-foreground">{micStatus.status}</span>
              <MiniLevelBar level={micStatus.levelRms} active={micStatus.status === 'active'} />
            </div>

            <div className="glass-pill inline-flex items-center gap-2 rounded-full px-3 py-1.5">
              <MonitorSpeaker className="h-3.5 w-3.5 text-interviewer" />
              <span className="text-muted-foreground">System:</span>
              <span className="font-medium capitalize text-foreground">{sysStatus.status}</span>
              <MiniLevelBar level={sysStatus.levelRms} active={sysStatus.status === 'active'} />
            </div>

            <div className="glass-pill inline-flex items-center gap-1.5 rounded-full px-3 py-1.5">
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

            <button
              type="button"
              onClick={() => openSettingsTab('ai')}
              className="glass-pill inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 transition-colors hover:bg-surface-hover cursor-pointer"
            >
              <Sparkles className="h-3.5 w-3.5 text-accent" />
              <span className="text-muted-foreground">AI:</span>
              <span
                className={cn(
                  'h-1.5 w-1.5 rounded-full',
                  settings.mockAiMode
                    ? 'bg-warning'
                    : openAiStatus.hasApiKey
                      ? 'bg-success'
                      : 'bg-muted-foreground/40'
                )}
              />
              <span className="font-medium text-foreground">{aiLabel}</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => openSettingsTab('audio')}
            className="glass-pill inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] font-medium text-muted-foreground transition-colors hover:bg-surface-hover hover:text-foreground cursor-pointer"
          >
            <Activity className="h-3 w-3 text-interviewer" />
            Audio Diagnostics
          </button>
        </div>
      )}

      {/* Error Banner */}
      {combinedError && (
        <div className="flex shrink-0 items-center gap-2 rounded-2xl border border-danger/30 bg-danger-muted px-4 py-2.5 text-xs text-danger shadow-[var(--shadow-card)]">
          <AlertCircle className="h-3.5 w-3.5 shrink-0" />
          <span className="flex-1">{combinedError}</span>
        </div>
      )}

      {/* Degraded / Reconnecting / Silence Warnings */}
      {sourceWarnings.length > 0 && (
        <div className="flex shrink-0 flex-col gap-1 rounded-2xl border border-warning/30 bg-warning/10 px-4 py-2 text-[11px] text-warning shadow-[var(--shadow-card)]">
          {sourceWarnings.map((warning) => (
            <div key={warning} className="flex items-center gap-2">
              <AlertTriangle className="h-3 w-3 shrink-0" />
              <span>{warning}</span>
            </div>
          ))}
        </div>
      )}

      {/* Floating Workspace Split: Transcript + AI Assistant Panel */}
      <div className="flex min-h-0 flex-1 gap-3.5 overflow-hidden">
        <LiveTranscriptPanel sessionStatus={activeSession.status} />

        {assistantPanelOpen && <AssistantPanel />}
      </div>

      <SessionContextDrawer />
      <StartSessionDialog open={startDialogOpen} onOpenChange={setStartDialogOpen} />
    </div>
  )
}
