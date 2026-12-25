import { useCallback, useEffect, useState } from 'react'
import {
  AlertTriangle,
  Info,
  Mic,
  MonitorSpeaker,
  RefreshCw,
  Square,
  Volume2
} from 'lucide-react'
import type { AudioSourceCaptureSnapshot } from '@shared/types/audio'
import { cn } from '@/lib/utils'
import { useAudioStore } from '@/stores/useAudioStore'
import { useSettingsStore } from '@/stores/useSettingsStore'
import { useSessionStore } from '@/stores/useSessionStore'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'
import {
  listMicrophones,
  listSystemAudioSources,
  subscribeDeviceChanges
} from './audioDeviceService'
import { dualAudioCaptureManager } from './dualAudioCaptureManager'

function LevelMeter({ rms, peak, active }: { rms: number; peak: number; active: boolean }) {
  const rmsPct = Math.min(100, Math.round(rms * 100))
  const peakPct = Math.min(100, Math.round(peak * 100))

  return (
    <div className="relative h-2.5 w-full overflow-hidden rounded-sm bg-muted border border-border">
      <div
        className={cn(
          'h-full transition-[width] duration-75',
          active
            ? rmsPct > 85
              ? 'bg-warning'
              : 'bg-accent'
            : 'bg-muted-foreground/30'
        )}
        style={{ width: `${rmsPct}%` }}
      />
      {active && peakPct > 0 && (
        <div
          className="absolute top-0 bottom-0 w-0.5 bg-foreground/75 transition-[left] duration-75"
          style={{ left: `calc(${peakPct}% - 1px)` }}
        />
      )}
    </div>
  )
}

function statusBadgeVariant(status: AudioSourceCaptureSnapshot['status']) {
  switch (status) {
    case 'active':
      return 'success' as const
    case 'starting':
      return 'accent' as const
    case 'error':
    case 'disconnected':
    case 'unsupported':
      return 'danger' as const
    default:
      return 'neutral' as const
  }
}

export function AudioDiagnosticsPanel() {
  const settings = useSettingsStore((s) => s.settings)
  const updateSettings = useSettingsStore((s) => s.updateSettings)
  const sessionStatus = useSessionStore((s) => s.activeSession.status)

  const microphones = useAudioStore((s) => s.microphones)
  const systemSources = useAudioStore((s) => s.systemSources)
  const captureMode = useAudioStore((s) => s.captureMode)
  const snapshots = useAudioStore((s) => s.snapshots)
  const setMicrophones = useAudioStore((s) => s.setMicrophones)
  const setSystemSources = useAudioStore((s) => s.setSystemSources)

  const [refreshing, setRefreshing] = useState(false)
  const [diagError, setDiagError] = useState<string | null>(null)

  const isSessionRunning = sessionStatus === 'active' || sessionStatus === 'starting'

  const refreshDevices = useCallback(async () => {
    setRefreshing(true)
    try {
      const [mics, screens] = await Promise.all([listMicrophones(), listSystemAudioSources()])
      setMicrophones(mics)
      setSystemSources(screens)
    } catch (err) {
      setDiagError(err instanceof Error ? err.message : 'Unable to enumerate audio devices.')
    } finally {
      setRefreshing(false)
    }
  }, [setMicrophones, setSystemSources])

  useEffect(() => {
    let cancelled = false
    const syncDevices = () => {
      void Promise.all([listMicrophones(), listSystemAudioSources()])
        .then(([mics, screens]) => {
          if (cancelled) return
          setMicrophones(mics)
          setSystemSources(screens)
        })
        .catch((err) => {
          if (cancelled) return
          setDiagError(err instanceof Error ? err.message : 'Unable to enumerate audio devices.')
        })
    }

    syncDevices()
    const unsubscribe = subscribeDeviceChanges(syncDevices)
    return () => {
      cancelled = true
      unsubscribe()
    }
  }, [setMicrophones, setSystemSources])

  const selectedMicValue = settings.selectedMicrophoneId ?? 'default'
  const selectedSysValue = settings.selectedSystemSourceId ?? systemSources[0]?.id ?? 'default'

  const micSnapshot = snapshots.microphone
  const sysSnapshot = snapshots.system
  const anyTesting =
    captureMode === 'diagnostics' &&
    (micSnapshot.status === 'active' ||
      micSnapshot.status === 'starting' ||
      sysSnapshot.status === 'active' ||
      sysSnapshot.status === 'starting')

  const handleTest = async (microphone: boolean, system: boolean) => {
    setDiagError(null)
    try {
      await dualAudioCaptureManager.startDiagnosticsTest({
        microphone,
        system,
        selectedMicrophoneId: settings.selectedMicrophoneId,
        selectedSystemSourceId: settings.selectedSystemSourceId
      })
    } catch (err) {
      setDiagError(err instanceof Error ? err.message : 'Failed to start audio test.')
    }
  }

  const handleStop = async () => {
    setDiagError(null)
    await dualAudioCaptureManager.stopAll()
  }

  return (
    <div className="space-y-4">
      {/* Device Selection */}
      <div className="rounded-xl border border-border/80 bg-surface p-5 shadow-[var(--shadow-card)] space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-xs font-semibold">Audio Devices</h2>
            <p className="text-[11px] text-muted-foreground">
              Microphone and Windows system playback remain strictly independent streams.
            </p>
          </div>
          <Button
            size="sm"
            variant="secondary"
            disabled={refreshing}
            onClick={() => void refreshDevices()}
          >
            <RefreshCw className={cn('h-3 w-3', refreshing && 'animate-spin')} />
            Refresh
          </Button>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label className="flex items-center gap-1.5">
              <Mic className="h-3.5 w-3.5 text-accent" />
              Microphone input device
            </Label>
            <Select
              value={selectedMicValue}
              onValueChange={(value) =>
                void updateSettings({
                  selectedMicrophoneId: value === 'default' ? null : value
                })
              }
            >
              <SelectTrigger>
                <SelectValue placeholder="Default microphone" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="default">System Default Microphone</SelectItem>
                {microphones
                  .filter((d) => d.deviceId && d.deviceId !== 'default')
                  .map((device, index) => (
                    <SelectItem key={device.deviceId} value={device.deviceId}>
                      {device.label || `Microphone ${index + 1}`}
                    </SelectItem>
                  ))}
              </SelectContent>
            </Select>
            <p className="text-[10px] text-muted-foreground">
              {microphones.length === 0
                ? 'No input devices detected. Grant microphone permission or refresh.'
                : `${microphones.length} input device(s) detected.`}
            </p>
          </div>

          <div className="space-y-1.5">
            <Label className="flex items-center gap-1.5">
              <MonitorSpeaker className="h-3.5 w-3.5 text-muted-foreground" />
              System loopback display source
            </Label>
            <Select
              value={selectedSysValue}
              onValueChange={(value) =>
                void updateSettings({
                  selectedSystemSourceId: value === 'default' ? null : value
                })
              }
            >
              <SelectTrigger>
                <SelectValue placeholder="Primary display (loopback)" />
              </SelectTrigger>
              <SelectContent>
                {systemSources.length === 0 ? (
                  <SelectItem value="default">Primary Display (Loopback)</SelectItem>
                ) : (
                  systemSources.map((src) => (
                    <SelectItem key={src.id} value={src.id}>
                      {src.name}
                    </SelectItem>
                  ))
                )}
              </SelectContent>
            </Select>
            <p className="text-[10px] text-muted-foreground">
              Captures all Windows playback audio (Teams, Zoom, Meet, browsers).
            </p>
          </div>
        </div>

        <div className="flex items-start gap-2 rounded-md border border-border bg-surface-elevated px-3 py-2 text-[11px] text-muted-foreground">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-accent" />
          <span>
            Electron uses a display source solely to initiate Windows loopback audio capture.
            Video frames are disabled and never displayed, recorded, or transmitted. This captures
            system playback audio rather than isolating a specific output endpoint.
          </span>
        </div>
      </div>

      {/* Offline Audio Diagnostics */}
      <div className="rounded-xl border border-border/80 bg-surface p-5 shadow-[var(--shadow-card)] space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-xs font-semibold flex items-center gap-1.5">
              <Volume2 className="h-3.5 w-3.5 text-accent" />
              Live Audio Diagnostics
            </h2>
            <p className="text-[11px] text-muted-foreground">
              Verify microphone and system audio locally — no Deepgram API key required.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {anyTesting ? (
              <Button size="sm" variant="danger" onClick={() => void handleStop()}>
                <Square className="h-3 w-3" />
                Stop Audio Test
              </Button>
            ) : (
              <>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={isSessionRunning}
                  onClick={() => void handleTest(true, false)}
                >
                  Test Mic
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={isSessionRunning}
                  onClick={() => void handleTest(false, true)}
                >
                  Test System
                </Button>
                <Button
                  size="sm"
                  disabled={isSessionRunning}
                  onClick={() => void handleTest(true, true)}
                >
                  Test Both
                </Button>
              </>
            )}
          </div>
        </div>

        {isSessionRunning && (
          <p className="text-[11px] text-warning">
            Pause or end the active session before running standalone audio diagnostics.
          </p>
        )}

        {diagError && (
          <div className="rounded-md border border-danger/30 bg-danger-muted px-3 py-2 text-[11px] text-danger">
            {diagError}
          </div>
        )}

        <div className="grid gap-3 sm:grid-cols-2">
          {([
            {
              title: 'Microphone (You)',
              icon: Mic,
              snapshot: micSnapshot
            },
            {
              title: 'System Audio (Interviewer)',
              icon: MonitorSpeaker,
              snapshot: sysSnapshot
            }
          ] as const).map(({ title, icon: Icon, snapshot }) => {
            const active = snapshot.status === 'active'
            return (
              <div
                key={snapshot.source}
                className="rounded-md border border-border bg-surface-elevated p-3 space-y-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-xs font-medium">
                    <Icon className="h-3.5 w-3.5 text-muted-foreground" />
                    {title}
                  </div>
                  <Badge variant={statusBadgeVariant(snapshot.status)}>{snapshot.status}</Badge>
                </div>

                <LevelMeter rms={snapshot.levelRms} peak={snapshot.levelPeak} active={active} />

                <dl className="space-y-1 text-[10px] text-muted-foreground font-mono">
                  <div className="flex justify-between gap-2">
                    <dt>Source</dt>
                    <dd className="truncate max-w-[170px] text-foreground">
                      {snapshot.deviceLabel ?? '—'}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt>Input rate</dt>
                    <dd className="text-foreground">
                      {snapshot.inputSampleRate ? `${snapshot.inputSampleRate} Hz` : '—'}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt>Output</dt>
                    <dd className="text-foreground">PCM16 · Mono · 16 kHz</dd>
                  </div>
                </dl>

                {snapshot.isSilentWarning && active && (
                  <p className="flex items-center gap-1.5 text-[10px] text-warning">
                    <AlertTriangle className="h-3 w-3 shrink-0" />
                    No audio input detected yet.
                  </p>
                )}

                {snapshot.error && (
                  <p className="rounded border border-danger/30 bg-danger-muted px-2 py-1 text-[10px] text-danger">
                    {snapshot.error}
                  </p>
                )}
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}
