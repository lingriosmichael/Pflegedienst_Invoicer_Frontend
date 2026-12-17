import * as React from "react"
import type { LucideIcon } from "lucide-react"

import { cn } from "@/lib/utils"

/**
 * One empty state for the whole app (components.md §5).
 * - `panel` (default): its own panel, for a page section with nothing in it yet.
 * - `inline`: no border or background, inside an existing panel or table.
 * Title is a statement, at most one action.
 */
function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  variant = "panel",
  className,
}: {
  icon?: LucideIcon
  title: React.ReactNode
  description?: React.ReactNode
  action?: React.ReactNode
  variant?: "panel" | "inline"
  className?: string
}) {
  return (
    <div
      data-slot="empty-state"
      className={cn(
        "flex flex-col items-center gap-3 px-6 text-center",
        variant === "panel" ? "panel py-12" : "py-10",
        className
      )}
    >
      {Icon && (
        <span className="flex size-10 items-center justify-center rounded-full bg-primary-soft text-primary">
          <Icon className="size-5" strokeWidth={1.75} aria-hidden="true" />
        </span>
      )}
      <div className="flex max-w-[48ch] flex-col gap-1">
        <p className="text-section font-semibold text-text-primary">{title}</p>
        {description && <p className="text-body text-text-secondary">{description}</p>}
      </div>
      {action && <div className="mt-1 flex items-center justify-center">{action}</div>}
    </div>
  )
}

export { EmptyState }
