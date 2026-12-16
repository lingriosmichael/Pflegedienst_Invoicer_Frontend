import { cn } from "@/lib/utils"

/**
 * Count of items that need action (components.md §2.1). Hidden at 0, "99+"
 * above 99. Decorative: the surrounding link or tab carries the count in its
 * accessible name.
 */
function CountBadge({
  count,
  overdue = false,
  className,
}: {
  count: number
  overdue?: boolean
  className?: string
}) {
  if (count <= 0) return null
  return (
    <span
      data-slot="count-badge"
      aria-hidden="true"
      className={cn(
        "inline-flex h-5 min-w-6 shrink-0 items-center justify-center rounded-full px-1.5 text-caption font-semibold tabular-nums",
        overdue ? "bg-amber-soft text-warning-foreground" : "bg-primary-soft text-primary",
        className
      )}
    >
      {count > 99 ? "99+" : count}
    </span>
  )
}

export { CountBadge }
