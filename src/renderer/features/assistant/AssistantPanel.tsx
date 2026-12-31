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
    <aside className="flex w-[390px] lg:w-[440px] xl:w-[480px] shrink-0 flex-col overflow-hidden rounded-[24px] glass-panel">
      {/* Header */}
      <div className="flex h-12 shrink-0 items-center justify-between gap-2 border-b border-border/60 px-4.5">
        <div className="flex min-w-0 items-center gap-2">
          <span className="flex h-6.5 w-6.5 shrink-0 items-center justify-center rounded-xl bg-accent/14 text-accent">
            <Sparkles className="h-3.5 w-3.5" />
          </span>
          <span className="text-[13px] font-semibold tracking-tight text-foreground">
            Assistant
          </span>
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
          variant="secondary"
          className="h-7 px-2.5 text-[11px]"
          onClick={() => setContextDrawerOpen(true, 'live')}
        >
          <Layers className="h-3 w-3 text-accent" />
          Context
          {liveNotesCount > 0 && (
            <span className="rounded-full bg-accent/20 px-1.5 font-mono text-[9.5px] text-accent">
              {liveNotesCount}
            </span>
          )}
        </Button>
      </div>

      {/* Controls Strip */}
      <div className="space-y-2.5 border-b border-border/50 px-4 py-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-0.5 rounded-full p-0.5 segmented-track">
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
                    'rounded-full px-3 py-1 text-[10.5px] font-medium transition-all cursor-pointer',
                    active
                      ? 'segmented-item-active text-foreground'
                      : 'border border-transparent text-muted-foreground hover:text-foreground'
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
            className="flex items-center gap-1.5 text-[10px] font-medium text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
          >
            <span
              className={cn(
                'rounded-full px-2 py-0.5 border',
                hasResume
                  ? 'border-success/25 bg-success/10 text-success'
                  : 'border-border bg-muted/60 opacity-75'
              )}
            >
              Resume {hasResume ? '✓' : '—'}
            </span>
            <span
              className={cn(
                'rounded-full px-2 py-0.5 border',
                hasJd
                  ? 'border-success/25 bg-success/10 text-success'
                  : 'border-border bg-muted/60 opacity-75'
              )}
            >
              JD {hasJd ? '✓' : '—'}
            </span>
            {liveNotesCount > 0 && (
              <span className="rounded-full border border-accent/25 bg-accent-muted px-2 py-0.5 text-accent">
                {liveNotesCount} live
              </span>
            )}
          </button>
        </div>

        {/* Primary Action Bar */}
        <div className="flex items-center gap-1.5">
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
                variant="secondary"
                className="h-7.5 w-7.5"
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
      </div>

      {/* Missing OpenAI Key Banner */}
      {!aiConfigured && (
        <div className="mx-3.5 mt-3 flex items-start gap-2 rounded-2xl border border-warning/30 bg-warning/10 px-3.5 py-2.5 text-[11px] text-warning">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <div className="space-y-0.5">
            <p className="font-medium">OpenAI API key is not configured.</p>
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

      {/* Main Response Reading Area */}
      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4 space-y-3.5">
        {error && (
          <div className="flex items-start gap-2 rounded-xl border border-danger/25 bg-danger-muted px-3 py-2 text-[11px] text-danger">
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
          <div className="flex h-full min-h-[180px] flex-col items-center justify-center text-center px-4">
            <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl glass-card ring-4 ring-accent/10">
              <Sparkles className="h-6 w-6 text-accent" />
            </div>
            <p className="text-sm font-semibold tracking-tight text-foreground">
              Ready to generate
            </p>
            <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
              Click <span className="font-medium text-foreground">Generate Answer</span> for the
              latest interviewer turn, select any transcript row, or enter a question below to test
              independently of audio capture.
            </p>
          </div>
        ) : (
          <div className="space-y-3.5">
            {/* Linked Question Card */}
            <div className="rounded-[18px] glass-card border-l-2 border-l-interviewer/65 px-4 py-3 space-y-1.5">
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
              <p className="text-[11.5px] leading-snug text-muted-foreground line-clamp-3">
                &ldquo;{displayedAnswer.questionText}&rdquo;
              </p>
            </div>

            {/* Streamed Answer Body */}
            <div className="rounded-[20px] glass-card p-5">
              {displayedText.length === 0 && isViewingStreaming ? (
                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-accent" />
                  <span>Assembling context and waiting for first token…</span>
                </div>
              ) : (
                <div className="space-y-2.5 text-[14px] leading-[1.68] text-foreground whitespace-pre-wrap break-words">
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
              <div className="rounded-xl border border-warning/25 bg-warning/8 px-3 py-2 text-[10px] text-warning">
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
                          'w-full rounded-2xl px-3.5 py-2.5 text-left transition-all cursor-pointer',
                          active
                            ? 'border border-accent/45 bg-accent-muted/50 shadow-[var(--shadow-control)]'
                            : 'glass-card hover:border-border-strong'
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

      {/* Floating Composer Footer */}
      <div className="shrink-0 border-t border-border/50 p-3.5 pt-2.5 space-y-1.5">
        <div className="flex items-center justify-between px-1 text-[10px] text-muted-foreground">
          <span>Ask or test a question manually</span>
          <span>
            {ANSWER_LENGTH_PRESETS[effectiveLength].label} ·{' '}
            {ANSWER_LENGTH_PRESETS[effectiveLength].durationRange}
          </span>
        </div>
        <div className="flex items-end gap-2 rounded-[20px] border border-border bg-[var(--input-bg)] p-2 pl-3.5 shadow-[var(--shadow-control)] transition-all focus-within:border-accent/65 focus-within:ring-[3px] focus-within:ring-accent/15">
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
            placeholder="Ask a follow-up or test a question… (Enter to send)"
            className="min-h-[44px] flex-1 resize-none border-0 bg-transparent p-0 py-1 text-xs shadow-none focus-visible:border-0 focus-visible:ring-0"
            disabled={isStreaming}
          />
          <Button
            size="icon"
            className="h-8 w-8 shrink-0 rounded-full"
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
          <p className="truncate px-1 text-[10.5px] text-accent">
            Selected transcript ({formatDurationMs(selectedSegment.startTimeMs)}): &ldquo;
            {selectedSegment.text}&rdquo;
          </p>
        )}
      </div>
    </aside>
  )
}
