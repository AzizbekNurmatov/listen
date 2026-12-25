import { Sparkles } from 'lucide-react'
import { formatDurationMs } from '@shared/utils/format'
import {
  SPEAKER_LABEL,
  type InterimTranscriptEntry,
  type TranscriptEntry
} from '@shared/types/transcript'
import { cn } from '@/lib/utils'
import { Badge } from '@/components/ui/badge'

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
        'group rounded-xl border px-4 py-3 transition-all shadow-[var(--shadow-card)]',
        onSelect && 'cursor-pointer',
        selected
          ? 'border-accent bg-accent-muted/50 ring-1 ring-accent/30'
          : isSelf
            ? 'border-accent/20 bg-accent-muted/25 hover:border-accent/40'
            : 'border-border/80 bg-surface hover:border-border-strong',
        entry.isUtteranceEnd && 'mb-3'
      )}
    >
      <div className="mb-1 flex items-center gap-2">
        <Badge variant={isSelf ? 'accent' : 'neutral'}>
          {SPEAKER_LABEL[entry.speaker]}
        </Badge>
        <span className="font-mono text-[10px] tabular-nums text-muted-foreground">
          {formatDurationMs(entry.startTimeMs)}
        </span>
        {selected && (
          <Badge variant="accent" className="text-[10px]">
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
                'inline-flex items-center gap-1 rounded border border-border bg-surface-elevated px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground transition-opacity hover:border-accent/50 hover:text-foreground cursor-pointer',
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
              className="h-1 w-1 rounded-full bg-muted-foreground/35"
              title="Utterance end"
            />
          )}
        </div>
      </div>
      <p className="text-[13px] leading-relaxed text-foreground whitespace-pre-wrap break-words">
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
        'rounded-xl border border-dashed px-4 py-3',
        isSelf
          ? 'border-accent/35 bg-accent-muted/15'
          : 'border-border-strong/70 bg-surface/60'
      )}
    >
      <div className="mb-1 flex items-center gap-2">
        <Badge variant={isSelf ? 'accent' : 'neutral'}>
          {SPEAKER_LABEL[entry.speaker]}
        </Badge>
        <span className="font-mono text-[10px] tabular-nums text-muted-foreground">
          {formatDurationMs(entry.startTimeMs)}
        </span>
        <span className="ml-auto inline-flex items-center gap-1 text-[10px] text-muted-foreground">
          <span className="h-1.5 w-1.5 rounded-full bg-accent animate-pulse" />
          live
        </span>
      </div>
      <p className="text-[13px] italic leading-relaxed text-muted-foreground whitespace-pre-wrap break-words">
        {entry.text}
      </p>
    </article>
  )
}
