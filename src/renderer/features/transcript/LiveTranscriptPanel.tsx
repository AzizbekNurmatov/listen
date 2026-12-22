import { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowDown, Radio } from 'lucide-react'
import type { SessionStatus } from '@shared/types/session'
import { useAppStore } from '@/stores/useAppStore'
import { useSettingsStore } from '@/stores/useSettingsStore'
import { useTranscriptStore } from '@/stores/useTranscriptStore'
import { InterimTranscriptRow, TranscriptRow } from './TranscriptRow'

const AUTO_SCROLL_THRESHOLD_PX = 64

export function LiveTranscriptPanel({ sessionStatus }: { sessionStatus: SessionStatus }) {
  const entries = useTranscriptStore((s) => s.entries)
  const interims = useTranscriptStore((s) => s.interims)
  const hasApiKey = useSettingsStore((s) => s.credentialStatus.hasApiKey)
  const mockMode = useSettingsStore((s) => s.settings.mockTranscriptionMode)
  const openSettingsTab = useAppStore((s) => s.openSettingsTab)

  const scrollRef = useRef<HTMLDivElement | null>(null)
  const isFollowingRef = useRef(true)
  const [showJumpButton, setShowJumpButton] = useState(false)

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

  useEffect(() => {
    if (isFollowingRef.current) {
      const el = scrollRef.current
      if (el) {
        el.scrollTop = el.scrollHeight
      }
    }
  }, [entries.length, interims.system?.text, interims.microphone?.text])

  const isBusy = sessionStatus === 'starting' || sessionStatus === 'ending'
  const isActive = sessionStatus === 'active'
  const isPaused = sessionStatus === 'paused'
  const isIdleOrEnded =
    sessionStatus === 'idle' || sessionStatus === 'completed' || sessionStatus === 'error'

  return (
    <section className="relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
      <div className="flex h-8 shrink-0 items-center justify-between border-b border-border px-4 text-[11px] text-muted-foreground">
        <span className="font-medium text-foreground/90">Live Transcript</span>
        <span className="font-mono tabular-nums">
          {entries.length} {entries.length === 1 ? 'entry' : 'entries'}
        </span>
      </div>

      <div
        ref={scrollRef}
        onScroll={handleScroll}
        className="flex min-h-0 flex-1 flex-col overflow-y-auto px-4 py-4"
      >
        {totalItems === 0 ? (
          <div className="mx-auto flex max-w-sm flex-1 flex-col items-center justify-center text-center">
            <div className="mb-3 flex h-9 w-9 items-center justify-center rounded-md border border-border bg-surface-elevated">
              <Radio className="h-4 w-4 text-muted-foreground" />
            </div>
            <p className="text-xs font-medium text-foreground">
              {isBusy
                ? 'Initializing transcription streams…'
                : isActive
                  ? 'Listening for speech'
                  : isPaused
                    ? 'Session paused'
                    : 'No transcript yet'}
            </p>
            <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
              {isIdleOrEnded
                ? 'Start a session to capture microphone and system audio and view real-time transcripts here.'
                : 'Interviewer audio (system playback) and your microphone appear chronologically as speech is detected.'}
            </p>
            {isIdleOrEnded && !hasApiKey && !mockMode && (
              <button
                type="button"
                onClick={() => openSettingsTab('transcription')}
                className="mt-3 text-[11px] text-accent hover:underline cursor-pointer"
              >
                Add a Deepgram API key or enable Mock Mode →
              </button>
            )}
          </div>
        ) : (
          <div className="mx-auto w-full max-w-3xl space-y-2 pb-4">
            {entries.map((entry) => (
              <TranscriptRow key={entry.id} entry={entry} />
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
          className="absolute bottom-4 right-5 inline-flex items-center gap-1.5 rounded-full border border-border-strong bg-surface-elevated px-3 py-1.5 text-[11px] font-medium text-foreground shadow-lg transition-colors hover:bg-surface-hover cursor-pointer"
        >
          <ArrowDown className="h-3 w-3 text-accent" />
          Jump to latest
        </button>
      )}
    </section>
  )
}
