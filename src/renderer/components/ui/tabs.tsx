import * as TabsPrimitive from '@radix-ui/react-tabs'
import type { ComponentPropsWithoutRef } from 'react'
import { cn } from '@/lib/utils'

export const Tabs = TabsPrimitive.Root

export function TabsList({
  className,
  ...props
}: ComponentPropsWithoutRef<typeof TabsPrimitive.List>) {
  return (
    <TabsPrimitive.List
      className={cn(
        'inline-flex items-center gap-1 rounded-full p-1 segmented-track max-w-full overflow-x-auto',
        className
      )}
      {...props}
    />
  )
}

export function TabsTrigger({
  className,
  ...props
}: ComponentPropsWithoutRef<typeof TabsPrimitive.Trigger>) {
  return (
    <TabsPrimitive.Trigger
      className={cn(
        'inline-flex h-8 items-center justify-center gap-1.5 whitespace-nowrap rounded-full border border-transparent px-3.5 text-xs font-medium text-muted-foreground transition-all hover:text-foreground focus-visible:outline-none data-[state=active]:bg-[var(--segmented-active-bg)] data-[state=active]:border-[var(--segmented-active-border)] data-[state=active]:text-foreground data-[state=active]:shadow-[var(--shadow-control)] cursor-pointer',
        className
      )}
      {...props}
    />
  )
}

export function TabsContent({
  className,
  ...props
}: ComponentPropsWithoutRef<typeof TabsPrimitive.Content>) {
  return (
    <TabsPrimitive.Content
      className={cn('focus-visible:outline-none pt-5', className)}
      {...props}
    />
  )
}
