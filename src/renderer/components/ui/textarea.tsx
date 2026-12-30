import type { TextareaHTMLAttributes } from 'react'
import { cn } from '@/lib/utils'

export function Textarea({
  className,
  ...props
}: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <textarea
      className={cn(
        'flex min-h-[88px] w-full resize-y rounded-xl border border-border bg-surface px-3 py-2 text-xs leading-relaxed text-foreground shadow-[var(--shadow-control)] placeholder:text-muted-foreground/70 transition-all focus-visible:border-accent/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/20 disabled:cursor-not-allowed disabled:opacity-50',
        className
      )}
      {...props}
    />
  )
}
