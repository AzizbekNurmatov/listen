import { Slot } from '@radix-ui/react-slot'
import { cva, type VariantProps } from 'class-variance-authority'
import type { ButtonHTMLAttributes } from 'react'
import { cn } from '@/lib/utils'

const buttonVariants = cva(
  'inline-flex shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-full text-xs font-medium transition-all duration-150 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-accent/25 disabled:pointer-events-none disabled:opacity-45 cursor-pointer select-none',
  {
    variants: {
      variant: {
        default:
          'bg-accent [background-image:var(--btn-primary-bg)] text-accent-foreground shadow-[var(--shadow-btn-primary)] hover:brightness-[1.06]',
        secondary:
          'glass-pill text-foreground hover:bg-surface-hover hover:border-border-strong',
        outline:
          'border border-border-strong bg-transparent text-foreground hover:bg-surface-hover/80',
        ghost:
          'bg-transparent text-muted-foreground hover:bg-surface-hover/75 hover:text-foreground',
        danger: 'bg-danger-muted text-danger border border-danger/25 hover:bg-danger/20',
        dangerSolid: 'bg-danger text-white shadow-[var(--shadow-control)] hover:brightness-105'
      },
      size: {
        default: 'h-8.5 px-4',
        sm: 'h-7.5 px-3 text-[11.5px]',
        lg: 'h-9.5 px-5 text-xs',
        icon: 'h-8 w-8'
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
