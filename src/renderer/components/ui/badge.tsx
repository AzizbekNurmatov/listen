import { cva, type VariantProps } from 'class-variance-authority'
import type { HTMLAttributes } from 'react'
import { cn } from '@/lib/utils'

const badgeVariants = cva(
  'inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10.5px] font-medium tracking-normal border whitespace-nowrap transition-colors',
  {
    variants: {
      variant: {
        neutral: 'border-border bg-muted/75 text-muted-foreground',
        accent: 'border-accent/25 bg-accent-muted text-accent',
        interviewer: 'border-interviewer/25 bg-interviewer-muted text-interviewer',
        success: 'border-success/25 bg-success/12 text-success',
        warning: 'border-warning/25 bg-warning/12 text-warning',
        danger: 'border-danger/25 bg-danger-muted text-danger'
      }
    },
    defaultVariants: {
      variant: 'neutral'
    }
  }
)

export interface BadgeProps
  extends HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ variant, className }))} {...props} />
}
