import { useState } from 'react'
import { AlertTriangle, CheckCircle2, FileText, Mic, MonitorSpeaker, ShieldCheck } from 'lucide-react'
import { ANSWER_LENGTH_ORDER, ANSWER_LENGTH_PRESETS } from '@shared/constants/ai'
import { INTERVIEW_TYPES, type AnswerLengthPreset } from '@shared/types/context'
import { formatSessionNameTemplate } from '@shared/utils/format'
import { useContextStore } from '@/stores/useContextStore'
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
import { Textarea } from '@/components/ui/textarea'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'

interface StartSessionDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
}

export function StartSessionDialog({ open, onOpenChange }: StartSessionDialogProps) {
  const settings = useSettingsStore((s) => s.settings)
  const credentialStatus = useSettingsStore((s) => s.credentialStatus)
  const openAiStatus = useSettingsStore((s) => s.openAiCredentialStatus)
  const persistentItems = useContextStore((s) => s.persistentItems)
  const preSessionDraft = useContextStore((s) => s.preSessionDraft)
  const updatePreSessionDraft = useContextStore((s) => s.updatePreSessionDraft)
  const resetPreSessionDraft = useContextStore((s) => s.resetPreSessionDraft)
  const startSession = useSessionStore((s) => s.startSession)
  const openSettingsTab = useAppStore((s) => s.openSettingsTab)
  const setActiveView = useAppStore((s) => s.setActiveView)

  const [title, setTitle] = useState('')
  const [enableMicrophone, setEnableMicrophone] = useState(settings.enableMicrophone)
  const [enableSystemAudio, setEnableSystemAudio] = useState(settings.enableSystemAudio)
  const [manualOnly, setManualOnly] = useState(false)
  const [consentConfirmed, setConsentConfirmed] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const isMockAudio = settings.mockTranscriptionMode
  const isMockAi = settings.mockAiMode
  const missingDeepgramKey = !manualOnly && !isMockAudio && !credentialStatus.hasApiKey
  const activeResume = persistentItems.find(
    (item) => item.kind === 'resume' && item.enabled && item.content.trim().length > 0
  )
  const effectiveAnswerLength: AnswerLengthPreset =
    preSessionDraft.answerLengthOverride ?? settings.defaultAnswerLength

  const canSubmit = manualOnly
    ? !submitting
    : consentConfirmed &&
      (enableMicrophone || enableSystemAudio) &&
      !missingDeepgramKey &&
      !submitting

  const handleOpenChange = (nextOpen: boolean) => {
    if (nextOpen) {
      setTitle(formatSessionNameTemplate(settings.defaultSessionNameTemplate))
      setEnableMicrophone(settings.enableMicrophone)
      setEnableSystemAudio(settings.enableSystemAudio)
      setManualOnly(!isMockAudio && !credentialStatus.hasApiKey)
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
      const hasDraft =
        preSessionDraft.companyName.trim().length > 0 ||
        preSessionDraft.positionTitle.trim().length > 0 ||
        preSessionDraft.interviewType.trim().length > 0 ||
        preSessionDraft.jobDescription.trim().length > 0 ||
        preSessionDraft.preparationNotes.trim().length > 0 ||
        preSessionDraft.sessionInstructions.trim().length > 0 ||
        preSessionDraft.answerLengthOverride !== null ||
        preSessionDraft.supportingDocuments.length > 0

      await startSession({
        title: title.trim() || undefined,
        enableMicrophone: manualOnly ? false : enableMicrophone,
        enableSystemAudio: manualOnly ? false : enableSystemAudio,
        consentConfirmed: manualOnly ? true : consentConfirmed,
        manualOnly,
        sessionContext: hasDraft ? preSessionDraft : undefined
      })
      // Reset the pre-session draft so session-specific context never leaks to unrelated sessions.
      if (hasDraft) {
        resetPreSessionDraft()
      }
      onOpenChange(false)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to start session.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="max-w-[540px] max-h-[88vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            Start New Session
            {isMockAudio && !manualOnly && <Badge variant="warning">Mock Audio</Badge>}
            {isMockAi && <Badge variant="warning">Mock AI</Badge>}
          </DialogTitle>
          <DialogDescription>
            Confirm readiness, optional interview context, and audio sources before starting.
          </DialogDescription>
        </DialogHeader>

        <div className="mt-3 space-y-4">
          {/* Readiness Status Strip */}
          <div className="rounded-xl border border-border/80 bg-surface-elevated/80 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <div className="flex flex-wrap items-center gap-3">
              <span className="flex items-center gap-1">
                <FileText className="h-3 w-3 text-muted-foreground" />
                {activeResume ? (
                  <span className="text-success font-medium">
                    Resume: {activeResume.documentMeta?.fileName ?? 'Active'}
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      onOpenChange(false)
                      setActiveView('context')
                    }}
                    className="text-muted-foreground hover:text-foreground underline cursor-pointer"
                  >
                    No resume set
                  </button>
                )}
              </span>

              <span className="flex items-center gap-1">
                <CheckCircle2
                  className={`h-3 w-3 ${
                    isMockAudio || credentialStatus.hasApiKey
                      ? 'text-success'
                      : 'text-warning'
                  }`}
                />
                <span>
                  Transcription:{' '}
                  {isMockAudio
                    ? 'Mock'
                    : credentialStatus.hasApiKey
                      ? 'Ready'
                      : 'Needs key'}
                </span>
              </span>

              <span className="flex items-center gap-1">
                <CheckCircle2
                  className={`h-3 w-3 ${
                    isMockAi || openAiStatus.hasApiKey ? 'text-success' : 'text-warning'
                  }`}
                />
                <span>
                  AI:{' '}
                  {isMockAi ? 'Mock' : openAiStatus.hasApiKey ? 'Ready' : 'Needs key'}
                </span>
              </span>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="session-title-input">Session title</Label>
            <Input
              id="session-title-input"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Staff Frontend Interview"
            />
          </div>

          {/* Optional Session Context Prep */}
          <div className="rounded-xl border border-border/80 bg-surface-elevated/40 p-3.5 space-y-2.5">
            <div className="flex items-center justify-between">
              <Label className="text-xs">Session context (optional)</Label>
              <button
                type="button"
                onClick={() => {
                  onOpenChange(false)
                  setActiveView('context')
                }}
                className="text-[10px] text-accent hover:underline cursor-pointer"
              >
                Full Context Prep →
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <Input
                placeholder="Company name"
                value={preSessionDraft.companyName}
                onChange={(e) => updatePreSessionDraft({ companyName: e.target.value })}
              />
              <Input
                placeholder="Position title"
                value={preSessionDraft.positionTitle}
                onChange={(e) => updatePreSessionDraft({ positionTitle: e.target.value })}
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <Select
                value={preSessionDraft.interviewType || 'none'}
                onValueChange={(value) =>
                  updatePreSessionDraft({ interviewType: value === 'none' ? '' : value })
                }
              >
                <SelectTrigger className="h-8 text-xs">
                  <SelectValue placeholder="Interview type" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Interview type (optional)</SelectItem>
                  {INTERVIEW_TYPES.map((type) => (
                    <SelectItem key={type} value={type}>
                      {type}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Select
                value={effectiveAnswerLength}
                onValueChange={(value) =>
                  updatePreSessionDraft({ answerLengthOverride: value as AnswerLengthPreset })
                }
              >
                <SelectTrigger className="h-8 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {ANSWER_LENGTH_ORDER.map((id) => (
                    <SelectItem key={id} value={id}>
                      {ANSWER_LENGTH_PRESETS[id].label} ({ANSWER_LENGTH_PRESETS[id].durationRange})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <Textarea
              rows={3}
              placeholder="Paste job description for this interview (isolated to this session)…"
              value={preSessionDraft.jobDescription}
              onChange={(e) => updatePreSessionDraft({ jobDescription: e.target.value })}
              className="min-h-[68px]"
            />
          </div>

          {/* Audio Capture Mode */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label>Audio capture</Label>
              <label className="flex items-center gap-2 text-[11px] text-muted-foreground cursor-pointer">
                <span>Manual / Text Only (no audio)</span>
                <Switch checked={manualOnly} onCheckedChange={setManualOnly} />
              </label>
            </div>

            {!manualOnly && (
              <div className="rounded-xl border border-border/80 bg-surface-elevated/60 divide-y divide-border/80">
                <div className="flex items-center justify-between px-3 py-2">
                  <div className="flex items-center gap-2.5">
                    <Mic className="h-3.5 w-3.5 text-accent" />
                    <div>
                      <p className="text-xs font-medium">Microphone audio</p>
                      <p className="text-[10px] text-muted-foreground">Labeled as You</p>
                    </div>
                  </div>
                  <Switch checked={enableMicrophone} onCheckedChange={setEnableMicrophone} />
                </div>

                <div className="flex items-center justify-between px-3 py-2">
                  <div className="flex items-center gap-2.5">
                    <MonitorSpeaker className="h-3.5 w-3.5 text-muted-foreground" />
                    <div>
                      <p className="text-xs font-medium">System playback audio</p>
                      <p className="text-[10px] text-muted-foreground">
                        Windows loopback · Labeled as Interviewer
                      </p>
                    </div>
                  </div>
                  <Switch checked={enableSystemAudio} onCheckedChange={setEnableSystemAudio} />
                </div>
              </div>
            )}
          </div>

          {manualOnly ? (
            <div className="rounded-xl border border-border/80 bg-surface-elevated/60 px-3.5 py-2.5 text-[11px] text-muted-foreground">
              Starts an isolated interview session without audio capture or Deepgram. You can enter
              questions manually or inject prerecorded transcript fixtures to test AI generation.
            </div>
          ) : (
            <div className="rounded-xl border border-border/80 bg-surface-elevated/60 px-3.5 py-2.5 text-[11px] text-muted-foreground space-y-1">
              {isMockAudio ? (
                <p className="text-warning font-medium">
                  Mock transcription mode is enabled. No audio will be sent to Deepgram.
                </p>
              ) : (
                <p>
                  Captured audio streams are sent live to{' '}
                  <span className="text-foreground font-medium">Deepgram</span> (Nova-3,{' '}
                  <span className="font-mono">{settings.language}</span>). Raw audio is never saved
                  to disk.
                </p>
              )}
            </div>
          )}

          {missingDeepgramKey && (
            <div className="flex items-start gap-2 rounded-md border border-warning/35 bg-warning/10 px-3 py-2 text-[11px] text-warning">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <div className="space-y-0.5">
                <p>No Deepgram API key is configured for live audio capture.</p>
                <div className="flex flex-wrap gap-3">
                  <button
                    type="button"
                    onClick={() => setManualOnly(true)}
                    className="underline hover:opacity-80 cursor-pointer"
                  >
                    Switch to Manual / Text Only
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onOpenChange(false)
                      openSettingsTab('transcription')
                    }}
                    className="underline hover:opacity-80 cursor-pointer"
                  >
                    Configure Deepgram in Settings
                  </button>
                </div>
              </div>
            </div>
          )}

          {!manualOnly && (
            <label className="flex items-start gap-2.5 rounded-xl border border-border/80 bg-surface-elevated/40 px-3.5 py-2.5 cursor-pointer select-none transition-colors hover:border-border-strong">
              <input
                type="checkbox"
                checked={consentConfirmed}
                onChange={(e) => setConsentConfirmed(e.target.checked)}
                className="mt-0.5 h-3.5 w-3.5 accent-[var(--accent)]"
              />
              <span className="text-[11px] leading-snug text-foreground flex items-start gap-1.5">
                <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-accent" />
                <span>
                  I confirm that I have permission to capture and transcribe this conversation.
                </span>
              </span>
            </label>
          )}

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
            {submitting ? 'Starting…' : manualOnly ? 'Start Manual Session' : 'Start Session'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
