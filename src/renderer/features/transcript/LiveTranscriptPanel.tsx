import { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowDown, FlaskConical, Radio } from 'lucide-react'
import type { SessionStatus } from '@shared/types/session'
import type { TranscriptFixtureSummary } from '@shared/types/transcript'
import { useAppStore } from '@/stores/useAppStore'
import { useAssistantStore } from '@/stores/useAssistantStore'
import { useContextStore } from '@/stores/useContextStore'
import { useSessionStore } from '@/stores/useSessionStore'
import { useSettingsStore } from '@/stores/useSettingsStore'
import { useTranscriptStore } from '@/stores/useTranscriptStore'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'
import { InterimTranscriptRow, TranscriptRow } from './TranscriptRow'

const AUTO_SCROLL_THRESHOLD_PX = 64

export function LiveTranscriptPanel({ sessionStatus }: { sessionStatus: SessionStatus }) {
  const entries = useTranscriptStore((s) => s.entries)
  const interims = useTranscriptStore((s) => s.interims)
  const hasApiKey = useSettingsStore((s) => s.credentialStatus.hasApiKey)
  const mockMode = useSettingsStore((s) => s.settings.mockTranscriptionMode)
  const defaultAnswerLength = useSettingsStore((s) => s.settings.defaultAnswerLength)
  const activeSessionId = useSessionStore((s) => s.activeSession.sessionId)
  const sessionLengthOverride = useContextStore(
    (s) => s.sessionBundle?.metadata.answerLengthOverride ?? null
  )
  const selectedTranscriptEntryId = useAssistantStore((s) => s.selectedTranscriptEntryId)
  const localLengthOverride = useAssistantStore((s) => s.answerLengthOverride)
  const selectTranscriptEntry = useAssistantStore((s) => s.selectTranscriptEntry)
  const generateFromLatestOrSelected = useAssistantStore((s) => s.generateFromLatestOrSelected)
  const openSettingsTab = useAppStore((s) => s.openSettingsTab)

  const [fixtures, setFixtures] = useState<TranscriptFixtureSummary[]>([])
  const [injecting, setInjecting] = useState(false)

  const scrollRef = useRef<HTMLDivElement | null>(null)
  const isFollowingRef = useRef(true)
  const [showJumpButton, setShowJumpButton] = useState(false)

  const isSessionOpen =
    activeSessionId !== null &&
    (sessionStatus === 'active' || sessionStatus === 'paused' || sessionStatus === 'starting')

  useEffect(() => {
    let active = true
    void window.cue.transcription
      .listFixtures()
      .then((list) => {
        if (active) setFixtures(list)
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }, [])

  const activeInterims = [interims.system, interims.microphone]
    .filter((item): item is NonNullable<typeof item> => item !== null)
    .sort((a, b) => a.startTimeMs - b.startTimeMs)

  const totalItems = entries.length + activeInterims.length

  const scrollToBottom = useCallback((behavior: ScrollBehavior = 'auto') => {
    const el = scrollRef.current
    if (!el) return
    el.scrollTo({ top: el.scrollHeight, behavior })
    isFollowingRef.current = true
    setShowJumpButton(false)
  }, [])

  const handleScroll = useCallback(() => {
    const el = scrollRef.current
    if (!el) return
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight
    const following = distanceFromBottom <= AUTO_SCROLL_THRESHOLD_PX
    isFollowingRef.current = following
    setShowJumpButton(!following && totalItems > 0)
  }, [totalItems])

  const lastEntry = entries.length > 0 ? entries[entries.length - 1] : null

  useEffect(() => {
    if (isFollowingRef.current) {
      const el = scrollRef.current
      if (el) {
        el.scrollTop = el.scrollHeight
      }
    }
  }, [
    entries.length,
    lastEntry?.id,
    lastEntry?.text,
    interims.system?.text,
    interims.microphone?.text
  ])

  const handleInjectFixture = async (fixtureId: string) => {
    if (!activeSessionId || !fixtureId || injecting) return
    setInjecting(true)
    try {
      await window.cue.transcription.injectFixture(activeSessionId, fixtureId)
    } finally {
      setInjecting(false)
    }
  }

  const handleGenerateForEntry = (entryId: string) => {
    if (selectedTranscriptEntryId !== entryId) {
      selectTranscriptEntry(entryId)
    }
    const effectiveLength = localLengthOverride ?? sessionLengthOverride ?? defaultAnswerLength
    // Set selection directly before calling generate to ensure the clicked entry is used.
    useAssistantStore.setState({ selectedTranscriptEntryId: entryId })
    void generateFromLatestOrSelected(activeSessionId, effectiveLength)
  }

  const isBusy = sessionStatus === 'starting' || sessionStatus === 'ending'
  const isActive = sessionStatus === 'active'
  const isPaused = sessionStatus === 'paused'
  const isIdleOrEnded =
    sessionStatus === 'idle' || sessionStatus === 'completed' || sessionStatus === 'error'

  return (
    <section className="relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-[24px] glass-panel">
      <div className="flex h-12 shrink-0 items-center justify-between gap-2 border-b border-border/60 px-5 text-[11px] text-muted-foreground">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="text-[13px] font-semibold tracking-tight text-foreground">
            Live Transcript
          </span>
          <span className="glass-pill rounded-full px-2 py-0.5 font-mono tabular-nums text-[10px] text-muted-foreground">
            {entries.length} {entries.length === 1 ? 'entry' : 'entries'}
          </span>
          {selectedTranscriptEntryId && (
            <button
              type="button"
              onClick={() => selectTranscriptEntry(null)}
              className="rounded-full bg-accent-muted px-2.5 py-0.5 text-[10.5px] font-medium text-accent transition-opacity hover:opacity-80 cursor-pointer"
            >
              Clear selection
            </button>
          )}
        </div>

        {isSessionOpen && fixtures.length > 0 && (
          <div className="flex items-center gap-1.5">
            <FlaskConical className="h-3.5 w-3.5 text-warning shrink-0" />
            <Select
              value=""
              disabled={injecting}
              onValueChange={(value) => void handleInjectFixture(value)}
            >
              <SelectTrigger className="h-7.5 w-[164px] rounded-full text-[11px] px-3">
                <SelectValue placeholder={injecting ? 'Injecting…' : 'Inject test fixture'} />
              </SelectTrigger>
              <SelectContent>
                {fixtures.map((fixture) => (
                  <SelectItem key={fixture.id} value={fixture.id}>
                    {fixture.label} ({fixture.turnCount})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}
      </div>

      <div
        ref={scrollRef}
        onScroll={handleScroll}
        className="flex min-h-0 flex-1 flex-col overflow-y-auto px-5 py-5"
      >
        {totalItems === 0 ? (
          <div className="mx-auto flex max-w-sm flex-1 flex-col items-center justify-center text-center">
            <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl glass-card ring-4 ring-interviewer/10">
              <Radio className="h-6 w-6 text-interviewer" />
            </div>
            <p className="text-sm font-semibold tracking-tight text-foreground">
              {isBusy
                ? 'Initializing transcription streams…'
                : isActive
                  ? 'Listening for speech'
                  : isPaused
                    ? 'Session paused'
                    : 'No transcript yet'}
            </p>
            <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
              {isIdleOrEnded
                ? 'Start a session (live audio, mock audio, or manual text-only) to transcribe or test interview questions here.'
                : 'Click any transcript row to select it as the question target, or inject a test fixture above.'}
            </p>
            {isIdleOrEnded && !hasApiKey && !mockMode && (
              <button
                type="button"
                onClick={() => openSettingsTab('transcription')}
                className="mt-4 glass-pill rounded-full px-4 py-1.5 text-[11.5px] font-medium text-accent transition-colors hover:bg-surface-hover cursor-pointer"
              >
                Add a Deepgram API key or enable Mock Mode →
              </button>
            )}
          </div>
        ) : (
          <div className="mx-auto w-full max-w-3xl space-y-3 pb-4">
            {entries.map((entry) => (
              <TranscriptRow
                key={entry.id}
                entry={entry}
                selected={selectedTranscriptEntryId === entry.id}
                onSelect={selectTranscriptEntry}
                onGenerateForEntry={handleGenerateForEntry}
              />
            ))}
            {activeInterims.map((interim) => (
              <InterimTranscriptRow key={interim.id} entry={interim} />
            ))}
          </div>
        )}
      </div>

      {showJumpButton && (
        <button
          type="button"
          onClick={() => scrollToBottom('smooth')}
          className="absolute bottom-4 right-5 inline-flex items-center gap-1.5 rounded-full glass-elevated px-4 py-2 text-xs font-medium text-foreground transition-transform hover:scale-[1.02] cursor-pointer"
        >
          <ArrowDown className="h-3 w-3 text-accent" />
          Jump to latest
        </button>
      )}
    </section>
  )
}
