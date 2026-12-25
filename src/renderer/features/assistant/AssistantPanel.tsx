import { useState } from 'react'
import {
  AlertTriangle,
  Check,
  Copy,
  History,
  Layers,
  Loader2,
  RotateCcw,
  Send,
  Sparkles,
  Square
} from 'lucide-react'
import { ANSWER_LENGTH_ORDER, ANSWER_LENGTH_PRESETS } from '@shared/constants/ai'
import type { AnswerLengthPreset } from '@shared/types/context'
import type { GeneratedAnswerRecord } from '@shared/types/ai'
import { formatDurationMs } from '@shared/utils/format'
import { cn } from '@/lib/utils'
import { useAppStore } from '@/stores/useAppStore'
import { useAssistantStore } from '@/stores/useAssistantStore'
import { useContextStore } from '@/stores/useContextStore'
import { useSessionStore } from '@/stores/useSessionStore'
import { useSettingsStore } from '@/stores/useSettingsStore'
import { useTranscriptStore } from '@/stores/useTranscriptStore'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'

function questionSourceLabel(source: GeneratedAnswerRecord['questionSource']): string {
  switch (source) {
    case 'manual_question':
      return 'Manual Question'
    case 'selected_transcript':
      return 'Selected Segment'
    default:
      return 'Latest Interviewer'
  }
}

export function AssistantPanel() {
  const settings = useSettingsStore((s) => s.settings)
  const openAiStatus = useSettingsStore((s) => s.openAiCredentialStatus)
  const openSettingsTab = useAppStore((s) => s.openSettingsTab)

  const activeSession = useSessionStore((s) => s.activeSession)
  const sessionId = activeSession.sessionId
  const entries = useTranscriptStore((s) => s.entries)

  const persistentItems = useContextStore((s) => s.persistentItems)
  const sessionBundle = useContextStore((s) => s.sessionBundle)
  const upsertSessionMetadata = useContextStore((s) => s.upsertSessionMetadata)

  const answers = useAssistantStore((s) => s.answers)
  const selectedAnswerId = useAssistantStore((s) => s.selectedAnswerId)
  const streamingAnswerId = useAssistantStore((s) => s.streamingAnswerId)
  const streamingText = useAssistantStore((s) => s.streamingText)
  const isStreaming = useAssistantStore((s) => s.isStreaming)
  const selectedTranscriptEntryId = useAssistantStore((s) => s.selectedTranscriptEntryId)
  const manualQuestion = useAssistantStore((s) => s.manualQuestion)
  const localLengthOverride = useAssistantStore((s) => s.answerLengthOverride)
  const error = useAssistantStore((s) => s.error)

  const generateFromLatestOrSelected = useAssistantStore((s) => s.generateFromLatestOrSelected)
  const generateFromManualQuestion = useAssistantStore((s) => s.generateFromManualQuestion)
  const cancelGeneration = useAssistantStore((s) => s.cancelGeneration)
  const regenerateAnswer = useAssistantStore((s) => s.regenerateAnswer)
  const selectAnswer = useAssistantStore((s) => s.selectAnswer)
  const setManualQuestion = useAssistantStore((s) => s.setManualQuestion)
  const setAnswerLengthOverride = useAssistantStore((s) => s.setAnswerLengthOverride)
  const setContextDrawerOpen = useAssistantStore((s) => s.setContextDrawerOpen)

  const [copiedId, setCopiedId] = useState<string | null>(null)
  const [showWarnings, setShowWarnings] = useState(false)

  const effectiveLength: AnswerLengthPreset =
    localLengthOverride ??
    sessionBundle?.metadata.answerLengthOverride ??
    settings.defaultAnswerLength

  const aiConfigured = settings.mockAiMode || openAiStatus.hasApiKey
  const displayedAnswer = answers.find((a) => a.id === selectedAnswerId) ?? answers[0] ?? null
  const isViewingStreaming =
    isStreaming && displayedAnswer !== null && displayedAnswer.id === streamingAnswerId
  const displayedText = isViewingStreaming
    ? streamingText
    : (displayedAnswer?.answerText ?? '')

  const hasResume = persistentItems.some(
    (item) => item.kind === 'resume' && item.enabled && item.content.trim().length > 0
  )
  const hasJd =
    sessionBundle?.sessionItems.some(
      (item) => item.kind === 'job_description' && item.enabled && item.content.trim().length > 0
    ) ?? false
  const liveNotesCount =
    sessionBundle?.liveItems.filter((item) => item.enabled && item.content.trim().length > 0)
      .length ?? 0

  const selectedSegment = selectedTranscriptEntryId
    ? entries.find((e) => e.id === selectedTranscriptEntryId)
    : null
  const hasInterviewerTurn = entries.some(
    (e) => e.speaker === 'interviewer' && e.text.trim().length > 0
  )
  const canGenerateFromTranscript = Boolean(selectedSegment || hasInterviewerTurn)

  const handleAnswerLengthChange = async (preset: AnswerLengthPreset) => {
    setAnswerLengthOverride(preset)
    if (sessionId && (activeSession.status === 'active' || activeSession.status === 'paused')) {
      await upsertSessionMetadata({ sessionId, answerLengthOverride: preset }).catch(() => {})
    }
  }

  const handleCopy = async (answer: GeneratedAnswerRecord) => {
    const text =
      isStreaming && answer.id === streamingAnswerId ? streamingText : answer.answerText
    if (!text.trim()) return
    try {
      await navigator.clipboard.writeText(text)
      setCopiedId(answer.id)
      window.setTimeout(() => setCopiedId((curr) => (curr === answer.id ? null : curr)), 1600)
    } catch {
      // Ignore clipboard failures in restricted environments.
    }
  }

  const handleManualSubmit = () => {
    if (!manualQuestion.trim() || isStreaming) return
    void generateFromManualQuestion(sessionId, manualQuestion, effectiveLength)
  }

  return (
    <aside className="flex w-[380px] lg:w-[440px] xl:w-[480px] shrink-0 flex-col border-l border-border/80 bg-surface/50">
      {/* Header */}
      <div className="flex h-10 shrink-0 items-center justify-between gap-2 border-b border-border/80 bg-surface/60 px-4 text-[11px]">
        <div className="flex min-w-0 items-center gap-1.5">
          <Sparkles className="h-3.5 w-3.5 shrink-0 text-accent" />
          <span className="font-medium text-foreground/90">Assistant</span>
          {settings.mockAiMode ? (
            <Badge variant="warning">Mock AI</Badge>
          ) : openAiStatus.hasApiKey ? (
            <Badge variant="success" className="truncate max-w-[140px] font-mono text-[10px]">
              {settings.openaiModel}
            </Badge>
          ) : (
            <Badge variant="neutral">Setup Needed</Badge>
          )}
        </div>

        <Button
          type="button"
          size="sm"
          variant="ghost"
          className="h-6 px-2 text-[11px]"
          onClick={() => setContextDrawerOpen(true, 'live')}
        >
          <Layers className="h-3 w-3 text-accent" />
          Context
          {liveNotesCount > 0 && (
            <span className="rounded bg-accent/20 px-1 font-mono text-[9px] text-accent">
              {liveNotesCount}
            </span>
          )}
        </Button>
      </div>

      {/* Answer Length + Context Summary Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/80 bg-background/60 px-4 py-2">
        <div className="flex items-center gap-0.5 rounded-lg border border-border/80 bg-surface-elevated p-0.5">
          {ANSWER_LENGTH_ORDER.map((presetId) => {
            const preset = ANSWER_LENGTH_PRESETS[presetId]
            const active = effectiveLength === presetId
            return (
              <button
                key={presetId}
                type="button"
                title={preset.durationRange}
                onClick={() => void handleAnswerLengthChange(presetId)}
                className={cn(
                  'rounded-md px-2.5 py-0.5 text-[10px] font-medium transition-all cursor-pointer',
                  active
                    ? 'bg-surface text-foreground shadow-2xs ring-1 ring-border/70'
                    : 'text-muted-foreground hover:text-foreground'
                )}
              >
                {preset.label}
              </button>
            )
          })}
        </div>

        <button
          type="button"
          onClick={() => setContextDrawerOpen(true, 'session')}
          className="flex items-center gap-2 text-[10px] text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
        >
          <span className={hasResume ? 'text-success' : 'opacity-60'}>
            Resume {hasResume ? '✓' : '—'}
          </span>
          <span className={hasJd ? 'text-success' : 'opacity-60'}>
            JD {hasJd ? '✓' : '—'}
          </span>
          <span className={liveNotesCount > 0 ? 'text-accent' : 'opacity-60'}>
            {liveNotesCount} live
          </span>
        </button>
      </div>

      {/* Missing OpenAI Key Banner */}
      {!aiConfigured && (
        <div className="flex items-start gap-2 border-b border-warning/35 bg-warning/10 px-3.5 py-2 text-[11px] text-warning">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <div className="space-y-0.5">
            <p>OpenAI API key is not configured.</p>
            <button
              type="button"
              onClick={() => openSettingsTab('ai')}
              className="underline hover:opacity-80 cursor-pointer"
            >
              Configure OpenAI or enable Mock AI Mode in Settings →
            </button>
          </div>
        </div>
      )}

      {/* Primary Action Bar */}
      <div className="flex items-center gap-1.5 border-b border-border px-3.5 py-2">
        {isStreaming ? (
          <Button
            size="sm"
            variant="danger"
            className="flex-1"
            onClick={() => void cancelGeneration()}
          >
            <Square className="h-3 w-3" />
            Stop Generation
          </Button>
        ) : (
          <Button
            size="sm"
            className="flex-1"
            disabled={!canGenerateFromTranscript}
            onClick={() => void generateFromLatestOrSelected(sessionId, effectiveLength)}
            title={
              selectedSegment
                ? 'Generate from selected transcript segment'
                : 'Generate from latest interviewer utterance'
            }
          >
            <Sparkles className="h-3 w-3" />
            {selectedSegment ? 'Generate from Selected' : 'Generate Answer'}
          </Button>
        )}

        {displayedAnswer && !isStreaming && (
          <>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => void regenerateAnswer(displayedAnswer.id, effectiveLength)}
              title="Regenerate using current context and selected answer length"
            >
              <RotateCcw className="h-3 w-3" />
              Regenerate
            </Button>
            <Button
              size="icon"
              variant="ghost"
              onClick={() => void handleCopy(displayedAnswer)}
              title="Copy answer"
            >
              {copiedId === displayedAnswer.id ? (
                <Check className="h-3.5 w-3.5 text-success" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
            </Button>
          </>
        )}
      </div>

      {/* Main Response Reading Area */}
      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3 space-y-3">
        {error && (
          <div className="flex items-start gap-2 rounded-md border border-danger/35 bg-danger-muted px-3 py-2 text-[11px] text-danger">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <div className="space-y-1">
              <p>{error.message}</p>
              {error.code === 'missing_api_key' && (
                <button
                  type="button"
                  onClick={() => openSettingsTab('ai')}
                  className="underline hover:opacity-80 cursor-pointer"
                >
                  Open AI Generation settings
                </button>
              )}
            </div>
          </div>
        )}

        {!displayedAnswer ? (
          <div className="flex h-full min-h-[180px] flex-col items-center justify-center text-center px-3">
            <div className="mb-2.5 flex h-9 w-9 items-center justify-center rounded-md border border-border bg-surface-elevated">
              <Sparkles className="h-4 w-4 text-muted-foreground" />
            </div>
            <p className="text-xs font-medium text-foreground">Ready to generate</p>
            <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
              Click <span className="text-foreground">Generate Answer</span> for the latest
              interviewer turn, select any transcript row, or enter a question below to test
              independently of audio capture.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {/* Linked Question Card */}
            <div className="rounded-xl border border-border/80 bg-surface px-3.5 py-2.5 shadow-[var(--shadow-card)] space-y-1">
              <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                <Badge variant="neutral">
                  {questionSourceLabel(displayedAnswer.questionSource)}
                </Badge>
                <Badge variant="accent" className="capitalize">
                  {displayedAnswer.answerLength}
                </Badge>
                {displayedAnswer.isMock && <Badge variant="warning">Mock AI</Badge>}
                {displayedAnswer.status === 'cancelled' && (
                  <Badge variant="warning">Stopped</Badge>
                )}
                {displayedAnswer.status === 'error' && (
                  <Badge variant="danger">Interrupted</Badge>
                )}
                {isViewingStreaming && (
                  <span className="ml-auto inline-flex items-center gap-1 text-accent">
                    <Loader2 className="h-3 w-3 animate-spin" />
                    Streaming
                  </span>
                )}
              </div>
              <p className="text-[11px] leading-snug text-muted-foreground line-clamp-3">
                &ldquo;{displayedAnswer.questionText}&rdquo;
              </p>
            </div>

            {/* Streamed Answer Body */}
            <div className="rounded-xl border border-border/80 bg-surface p-4 shadow-[var(--shadow-card)]">
              {displayedText.length === 0 && isViewingStreaming ? (
                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-accent" />
                  <span>Assembling context and waiting for first token…</span>
                </div>
              ) : (
                <div className="space-y-2.5 text-[13.5px] leading-[1.6] text-foreground whitespace-pre-wrap break-words">
                  {displayedText}
                  {isViewingStreaming && (
                    <span className="ml-0.5 inline-block h-3.5 w-1.5 animate-pulse bg-accent align-middle" />
                  )}
                </div>
              )}

              {displayedAnswer.isPartial && !isViewingStreaming && (
                <p className="mt-3 border-t border-border pt-2 text-[10px] text-warning">
                  Partial response preserved (
                  {displayedAnswer.status === 'cancelled'
                    ? 'generation was stopped'
                    : 'stream was interrupted'}
                  ).
                </p>
              )}
            </div>

            {/* Context Warnings */}
            {displayedAnswer.contextWarnings.length > 0 && (
              <div className="rounded-md border border-warning/30 bg-warning/5 px-3 py-2 text-[10px] text-warning">
                <button
                  type="button"
                  onClick={() => setShowWarnings((prev) => !prev)}
                  className="flex w-full items-center justify-between font-medium cursor-pointer"
                >
                  <span>
                    {displayedAnswer.contextWarnings.length} context{' '}
                    {displayedAnswer.contextWarnings.length === 1 ? 'limit note' : 'limit notes'}
                  </span>
                  <span>{showWarnings ? 'Hide' : 'Show'}</span>
                </button>
                {showWarnings && (
                  <ul className="mt-1.5 list-disc space-y-0.5 pl-4 text-warning/90">
                    {displayedAnswer.contextWarnings.map((warning) => (
                      <li key={warning}>{warning}</li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            {/* Answer History within Current Session */}
            {answers.length > 1 && (
              <div className="pt-2 border-t border-border space-y-1.5">
                <div className="flex items-center gap-1.5 text-[10px] font-medium text-muted-foreground">
                  <History className="h-3 w-3" />
                  Previous answers ({answers.length})
                </div>
                <div className="space-y-1">
                  {answers.map((item) => {
                    const active = item.id === displayedAnswer.id
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => selectAnswer(item.id)}
                        className={cn(
                          'w-full rounded-lg border px-3 py-2 text-left transition-all cursor-pointer',
                          active
                            ? 'border-accent/45 bg-accent-muted/35 shadow-2xs'
                            : 'border-border/80 bg-surface hover:border-border-strong'
                        )}
                      >
                        <div className="flex items-center justify-between gap-2 text-[10px]">
                          <span className="truncate font-medium text-foreground">
                            {item.questionText}
                          </span>
                          <span className="shrink-0 font-mono text-muted-foreground">
                            {new Date(item.createdAt).toLocaleTimeString([], {
                              hour: '2-digit',
                              minute: '2-digit'
                            })}
                          </span>
                        </div>
                        <div className="mt-0.5 flex items-center gap-1.5 text-[10px] text-muted-foreground">
                          <span className="capitalize">{item.answerLength}</span>
                          <span>·</span>
                          <span>{questionSourceLabel(item.questionSource)}</span>
                          {item.isPartial && <span className="text-warning">· partial</span>}
                          {item.isMock && <span className="text-warning">· mock</span>}
                        </div>
                      </button>
                    )
                  })}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Manual Question Entry Bar */}
      <div className="shrink-0 border-t border-border bg-surface/70 p-3 space-y-1.5">
        <div className="flex items-center justify-between text-[10px] text-muted-foreground">
          <span>Ask or test a question manually</span>
          <span>
            {ANSWER_LENGTH_PRESETS[effectiveLength].label} ·{' '}
            {ANSWER_LENGTH_PRESETS[effectiveLength].durationRange}
          </span>
        </div>
        <div className="flex items-end gap-1.5">
          <Textarea
            rows={2}
            value={manualQuestion}
            onChange={(e) => setManualQuestion(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault()
                handleManualSubmit()
              }
            }}
            placeholder="e.g., How do you design reliable IPC in Electron? (Enter to send)"
            className="min-h-[54px] resize-none text-xs"
            disabled={isStreaming}
          />
          <Button
            size="icon"
            className="h-[54px] w-9 shrink-0"
            disabled={!manualQuestion.trim() || isStreaming}
            onClick={handleManualSubmit}
            title="Generate answer for manual question"
          >
            {isStreaming ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Send className="h-3.5 w-3.5" />
            )}
          </Button>
        </div>
        {selectedSegment && (
          <p className="truncate text-[10px] text-accent">
            Selected transcript ({formatDurationMs(selectedSegment.startTimeMs)}): &ldquo;
            {selectedSegment.text}&rdquo;
          </p>
        )}
      </div>
    </aside>
  )
}
