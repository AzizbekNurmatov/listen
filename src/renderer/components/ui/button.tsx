import { Slot } from '@radix-ui/react-slot'
import { cva, type VariantProps } from 'class-variance-authority'
import type { ButtonHTMLAttributes } from 'react'
import { cn } from '@/lib/utils'

const buttonVariants = cva(
  'inline-flex shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl text-xs font-medium transition-all active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/30 disabled:pointer-events-none disabled:opacity-45 cursor-pointer select-none',
  {
    variants: {
      variant: {
        default:
          'bg-accent [background-image:var(--btn-primary-bg)] text-accent-foreground shadow-[var(--shadow-btn-primary)] hover:bg-accent-hover hover:brightness-[1.03]',
        secondary:
          'border border-border bg-surface text-foreground shadow-[var(--shadow-control)] hover:bg-surface-hover hover:border-border-strong',
        outline: 'border border-border bg-transparent text-foreground hover:bg-surface-hover/80',
        ghost:
          'bg-transparent text-muted-foreground hover:bg-surface-hover/80 hover:text-foreground',
        danger: 'bg-danger-muted text-danger border border-danger/20 hover:bg-danger/15',
        dangerSolid: 'bg-danger text-white shadow-[var(--shadow-control)] hover:opacity-90'
      },
      size: {
        default: 'h-8 px-3.5',
        sm: 'h-7 rounded-lg px-2.5 text-[11px]',
        lg: 'h-9 px-4 text-xs',
        icon: 'h-7 w-7 rounded-lg'
      }
    },
    defaultVariants: {
      variant: 'default',
      size: 'default'
    }
  }
)

export interface ButtonProps
  extends ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean
}

export function Button({ className, variant, size, asChild = false, ...props }: ButtonProps) {
  const Comp = asChild ? Slot : 'button'
  return <Comp className={cn(buttonVariants({ variant, size, className }))} {...props} />
}
