import { useState } from 'react'
import { AlertTriangle, Mic, MonitorSpeaker, ShieldCheck } from 'lucide-react'
import { formatSessionNameTemplate } from '@shared/utils/format'
import { useSettingsStore } from '@/stores/useSettingsStore'
import { useSessionStore } from '@/stores/useSessionStore'
import { useAppStore } from '@/stores/useAppStore'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { Badge } from '@/components/ui/badge'

interface StartSessionDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
}

export function StartSessionDialog({ open, onOpenChange }: StartSessionDialogProps) {
  const settings = useSettingsStore((s) => s.settings)
  const credentialStatus = useSettingsStore((s) => s.credentialStatus)
  const startSession = useSessionStore((s) => s.startSession)
  const openSettingsTab = useAppStore((s) => s.openSettingsTab)

  const [title, setTitle] = useState('')
  const [enableMicrophone, setEnableMicrophone] = useState(settings.enableMicrophone)
  const [enableSystemAudio, setEnableSystemAudio] = useState(settings.enableSystemAudio)
  const [consentConfirmed, setConsentConfirmed] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const isMock = settings.mockTranscriptionMode
  const missingKey = !isMock && !credentialStatus.hasApiKey
  const canSubmit =
    consentConfirmed && (enableMicrophone || enableSystemAudio) && !missingKey && !submitting

  const handleOpenChange = (nextOpen: boolean) => {
    if (nextOpen) {
      setTitle(formatSessionNameTemplate(settings.defaultSessionNameTemplate))
      setEnableMicrophone(settings.enableMicrophone)
      setEnableSystemAudio(settings.enableSystemAudio)
      setConsentConfirmed(false)
      setError(null)
    }
    onOpenChange(nextOpen)
  }

  const handleStart = async () => {
    if (!canSubmit) return
    setSubmitting(true)
    setError(null)
    try {
      await startSession({
        title: title.trim() || undefined,
        enableMicrophone,
        enableSystemAudio,
        consentConfirmed
      })
      onOpenChange(false)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to start session.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="max-w-[460px]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            Start New Session
            {isMock && <Badge variant="warning">Mock Mode</Badge>}
          </DialogTitle>
          <DialogDescription>
            Confirm audio sources and transcription permission before capturing begins.
          </DialogDescription>
        </DialogHeader>

        <div className="mt-4 space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="session-title-input">Session title</Label>
            <Input
              id="session-title-input"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Staff Frontend Interview"
            />
          </div>

          <div className="space-y-2">
            <Label>Audio sources to capture</Label>
            <div className="rounded-md border border-border bg-surface-elevated divide-y divide-border">
              <div className="flex items-center justify-between px-3 py-2.5">
                <div className="flex items-center gap-2.5">
                  <Mic className="h-3.5 w-3.5 text-accent" />
                  <div>
                    <p className="text-xs font-medium">Microphone audio</p>
                    <p className="text-[11px] text-muted-foreground">Labeled as You</p>
                  </div>
                </div>
                <Switch checked={enableMicrophone} onCheckedChange={setEnableMicrophone} />
              </div>

              <div className="flex items-center justify-between px-3 py-2.5">
                <div className="flex items-center gap-2.5">
                  <MonitorSpeaker className="h-3.5 w-3.5 text-muted-foreground" />
                  <div>
                    <p className="text-xs font-medium">System playback audio</p>
                    <p className="text-[11px] text-muted-foreground">
                      Windows loopback · Labeled as Interviewer
                    </p>
                  </div>
                </div>
                <Switch checked={enableSystemAudio} onCheckedChange={setEnableSystemAudio} />
              </div>
            </div>
          </div>

          <div className="rounded-md border border-border bg-surface-elevated px-3 py-2.5 text-[11px] text-muted-foreground space-y-1">
            {isMock ? (
              <p className="text-warning font-medium">
                Mock transcription mode is enabled. No microphone/system audio will be transmitted
                to Deepgram; simulated transcript events will be streamed locally.
              </p>
            ) : (
              <p>
                Captured audio streams are transmitted live to{' '}
                <span className="text-foreground font-medium">Deepgram</span> (Nova-3, language:{' '}
                <span className="text-foreground font-mono">{settings.language}</span>) for
                real-time transcription.
              </p>
            )}
            <p>
              Raw audio is never saved to disk. Finalized transcripts will be{' '}
              <span className="text-foreground font-medium">
                {settings.retainTranscripts ? 'saved locally in SQLite' : 'discarded when closed'}
              </span>
              .
            </p>
          </div>

          {missingKey && (
            <div className="flex items-start gap-2 rounded-md border border-warning/35 bg-warning/10 px-3 py-2 text-[11px] text-warning">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <div className="space-y-1">
                <p>No Deepgram API key is configured.</p>
                <button
                  type="button"
                  onClick={() => {
                    onOpenChange(false)
                    openSettingsTab('transcription')
                  }}
                  className="underline hover:opacity-80 cursor-pointer"
                >
                  Configure API key or enable Mock Mode in Settings
                </button>
              </div>
            </div>
          )}

          <label className="flex items-start gap-2.5 rounded-md border border-border bg-background/60 px-3 py-2.5 cursor-pointer select-none hover:border-border-strong">
            <input
              type="checkbox"
              checked={consentConfirmed}
              onChange={(e) => setConsentConfirmed(e.target.checked)}
              className="mt-0.5 h-3.5 w-3.5 accent-[#818cf8]"
            />
            <span className="text-[11px] leading-snug text-foreground flex items-start gap-1.5">
              <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-accent" />
              <span>
                I confirm that I have permission to capture and transcribe this conversation.
              </span>
            </span>
          </label>

          {error && (
            <p className="rounded border border-danger/30 bg-danger-muted px-2.5 py-1.5 text-[11px] text-danger">
              {error}
            </p>
          )}
        </div>

        <DialogFooter>
          <Button variant="secondary" onClick={() => onOpenChange(false)} disabled={submitting}>
            Cancel
          </Button>
          <Button onClick={() => void handleStart()} disabled={!canSubmit}>
            {submitting ? 'Starting…' : 'Start Session'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
