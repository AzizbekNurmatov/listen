import { Mic, MonitorSpeaker, Sparkles } from 'lucide-react'
import { formatDurationMs } from '@shared/utils/format'
import {
  SPEAKER_LABEL,
  type InterimTranscriptEntry,
  type SpeakerRole,
  type TranscriptEntry
} from '@shared/types/transcript'
import { cn } from '@/lib/utils'
import { Badge } from '@/components/ui/badge'

function SpeakerBadge({ speaker, isSelf }: { speaker: SpeakerRole; isSelf: boolean }) {
  const Icon = isSelf ? Mic : MonitorSpeaker
  return (
    <Badge
      variant={isSelf ? 'accent' : 'interviewer'}
      className={cn(
        'gap-1.5 px-2.5 py-0.5 text-[11px] font-semibold tracking-tight',
        isSelf ? 'border-accent/35 text-accent-hover' : 'border-interviewer/35'
      )}
    >
      <Icon className="h-3 w-3 shrink-0" aria-hidden="true" />
      <span>{SPEAKER_LABEL[speaker]}</span>
    </Badge>
  )
}

interface TranscriptRowProps {
  entry: TranscriptEntry
  selected?: boolean
  onSelect?: (entryId: string) => void
  onGenerateForEntry?: (entryId: string) => void
}

export function TranscriptRow({
  entry,
  selected = false,
  onSelect,
  onGenerateForEntry
}: TranscriptRowProps) {
  const isSelf = entry.source === 'microphone'

  return (
    <article
      onClick={() => onSelect?.(entry.id)}
      role={onSelect ? 'button' : undefined}
      tabIndex={onSelect ? 0 : undefined}
      onKeyDown={(e) => {
        if (onSelect && (e.key === 'Enter' || e.key === ' ')) {
          e.preventDefault()
          onSelect(entry.id)
        }
      }}
      className={cn(
        'group rounded-[18px] border border-l-[3.5px] px-4 py-3.5 transition-all duration-150',
        onSelect && 'cursor-pointer',
        selected
          ? isSelf
            ? 'border-accent/65 border-l-accent transcript-card-self-selected ring-1 ring-accent/30'
            : 'border-interviewer/65 border-l-interviewer transcript-card-interviewer-selected ring-1 ring-interviewer/30'
          : isSelf
            ? 'border-accent/20 border-l-accent transcript-card-self hover:border-accent/40 hover:border-l-accent'
            : 'border-interviewer/20 border-l-interviewer transcript-card-interviewer hover:border-interviewer/40 hover:border-l-interviewer',
        entry.isUtteranceEnd && 'mb-3'
      )}
    >
      <div className="mb-2 flex items-center gap-2">
        <SpeakerBadge speaker={entry.speaker} isSelf={isSelf} />
        <span className="rounded-full bg-muted/65 px-2 py-0.5 font-mono text-[10px] tabular-nums text-muted-foreground">
          {formatDurationMs(entry.startTimeMs)}
        </span>
        {selected && (
          <Badge variant={isSelf ? 'accent' : 'interviewer'} className="text-[10px]">
            Selected
          </Badge>
        )}

        <div className="ml-auto flex items-center gap-2">
          {onGenerateForEntry && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                onGenerateForEntry(entry.id)
              }}
              className={cn(
                'inline-flex items-center gap-1 rounded-full glass-pill px-2.5 py-0.5 text-[10.5px] font-medium text-muted-foreground transition-all hover:border-accent/50 hover:text-foreground cursor-pointer',
                selected ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
              )}
              title="Generate answer using this transcript segment"
            >
              <Sparkles className="h-2.5 w-2.5 text-accent" />
              Answer
            </button>
          )}
          {entry.isUtteranceEnd && (
            <span
              className={cn(
                'h-1 w-1 rounded-full',
                isSelf ? 'bg-accent/45' : 'bg-interviewer/45'
              )}
              title="Utterance end"
            />
          )}
        </div>
      </div>
      <p className="text-[13.5px] leading-[1.62] text-foreground whitespace-pre-wrap break-words">
        {entry.text}
      </p>
    </article>
  )
}

export function InterimTranscriptRow({ entry }: { entry: InterimTranscriptEntry }) {
  const isSelf = entry.source === 'microphone'

  return (
    <article
      className={cn(
        'rounded-[18px] border border-dashed border-l-[3.5px] [border-left-style:solid] px-4 py-3.5',
        isSelf
          ? 'border-accent/35 border-l-accent/80 transcript-card-self-interim'
          : 'border-interviewer/35 border-l-interviewer/80 transcript-card-interviewer-interim'
      )}
    >
      <div className="mb-2 flex items-center gap-2">
        <SpeakerBadge speaker={entry.speaker} isSelf={isSelf} />
        <span className="rounded-full bg-muted/65 px-2 py-0.5 font-mono text-[10px] tabular-nums text-muted-foreground">
          {formatDurationMs(entry.startTimeMs)}
        </span>
        <span
          className={cn(
            'ml-auto inline-flex items-center gap-1 text-[10px]',
            isSelf ? 'text-accent-hover' : 'text-interviewer'
          )}
        >
          <span
            className={cn(
              'h-1.5 w-1.5 rounded-full animate-pulse',
              isSelf ? 'bg-accent' : 'bg-interviewer'
            )}
          />
          live
        </span>
      </div>
      <p className="text-[13px] italic leading-relaxed text-foreground/80 whitespace-pre-wrap break-words">
        {entry.text}
      </p>
    </article>
  )
}
