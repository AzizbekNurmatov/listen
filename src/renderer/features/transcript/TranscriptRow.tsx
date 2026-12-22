import { formatDurationMs } from '@shared/utils/format'
import {
  SPEAKER_LABEL,
  type InterimTranscriptEntry,
  type TranscriptEntry
} from '@shared/types/transcript'
import { cn } from '@/lib/utils'
import { Badge } from '@/components/ui/badge'

export function TranscriptRow({ entry }: { entry: TranscriptEntry }) {
  const isSelf = entry.source === 'microphone'

  return (
    <article
      className={cn(
        'group rounded-md border px-3.5 py-2.5 transition-colors',
        isSelf
          ? 'border-accent/20 bg-accent-muted/40'
          : 'border-border/70 bg-surface/70',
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
        {entry.isUtteranceEnd && (
          <span
            className="ml-auto h-1 w-1 rounded-full bg-muted-foreground/35"
            title="Utterance end"
          />
        )}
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
        'rounded-md border border-dashed px-3.5 py-2.5',
        isSelf
          ? 'border-accent/35 bg-accent-muted/20'
          : 'border-border-strong/70 bg-surface/40'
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
