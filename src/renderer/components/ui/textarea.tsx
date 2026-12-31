import type { TextareaHTMLAttributes } from 'react'
import { cn } from '@/lib/utils'

export function Textarea({
  className,
  ...props
}: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <textarea
      className={cn(
        'flex min-h-[92px] w-full resize-y rounded-2xl border border-border bg-[var(--input-bg)] px-3.5 py-2.5 text-xs leading-relaxed text-foreground shadow-[var(--shadow-control)] placeholder:text-muted-foreground/65 transition-all focus-visible:border-accent/70 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-accent/20 disabled:cursor-not-allowed disabled:opacity-50',
        className
      )}
      {...props}
    />
  )
}
