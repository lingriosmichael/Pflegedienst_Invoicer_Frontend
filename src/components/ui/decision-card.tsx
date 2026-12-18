import * as React from "react"

import { cn } from "@/lib/utils"
import { Skeleton } from "@/components/ui/skeleton"

/**
 * One decision card for the app (review G1): take, close or skip one item.
 * Used for failed import entries (Monat step 1), Absetzungen (step 2),
 * nachgereichte Leistungen (step 3) and same-period conflicts.
 *
 * White panel, 1 px border, `rounded-lg`, `p-5`. Line 1 is the question
 * (`text-title`), line 2 the facts (`text-table text-text-secondary`), then
 * optional content and one left-aligned action row: primary (short label),
 * outline secondary, ghost "Überspringen". A state is a `StatusBadge` in
 * `badge`, never a coloured card background.
 *
 * Only the card that is the page's next step uses a filled primary button
 * (review G2); other cards pass `variant="outline"` to their main action.
 */
function DecisionCard({
  as: Tag = "article",
  eyebrow,
  title,
  titleId,
  titleRef,
  titleTabIndex,
  onTitleKeyDown,
  facts,
  badge,
  actions,
  children,
  className,
  ...props
}: Omit<React.HTMLAttributes<HTMLElement>, "title"> & {
  as?: "article" | "li" | "div"
  /** Small line above the title, e.g. "Absetzung 1 von 2". */
  eyebrow?: React.ReactNode
  title: React.ReactNode
  titleId?: string
  titleRef?: React.Ref<HTMLHeadingElement>
  titleTabIndex?: number
  onTitleKeyDown?: React.KeyboardEventHandler<HTMLHeadingElement>
  facts?: React.ReactNode
  badge?: React.ReactNode
  /** The action row; use {@link DecisionActions}. */
  actions?: React.ReactNode
  children?: React.ReactNode
}) {
  return (
    <Tag
      data-slot="decision-card"
      aria-labelledby={Tag === "article" ? titleId : undefined}
      className={cn(
        "flex flex-col gap-4 rounded-lg border border-border-default bg-surface p-4 shadow-xs sm:p-5",
        className
      )}
      {...props}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1">
          {eyebrow && <p className="text-caption font-medium text-text-secondary tabular-nums">{eyebrow}</p>}
          <h3
            id={titleId}
            ref={titleRef}
            tabIndex={titleTabIndex}
            onKeyDown={onTitleKeyDown}
            className="text-title font-semibold text-text-primary outline-none focus-visible:rounded-sm focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
          >
            {title}
          </h3>
          {facts && <p className="text-table text-text-secondary tabular-nums">{facts}</p>}
        </div>
        {badge && <div className="shrink-0">{badge}</div>}
      </div>
      {children}
      {actions}
    </Tag>
  )
}

/**
 * The card's one action row, left-aligned. Below `sm` every button takes the
 * full width and long labels wrap instead of being clipped (review G9).
 */
function DecisionActions({ className, children, note }: { className?: string; children: React.ReactNode; note?: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-2">
      <div
        className={cn(
          "flex flex-col items-stretch gap-2 sm:flex-row sm:flex-wrap sm:items-center",
          "[&>[data-slot=button]]:h-auto [&>[data-slot=button]]:min-h-10 [&>[data-slot=button]]:whitespace-normal max-sm:[&>[data-slot=button]]:w-full",
          className
        )}
      >
        {children}
      </div>
      {note}
    </div>
  )
}

/** Loading: the card at its final shape (title bar, fact bar, button bar; review M8). */
function DecisionCardSkeleton({ className }: { className?: string }) {
  return (
    <div
      className={cn("flex flex-col gap-4 rounded-lg border border-border-default bg-surface p-4 sm:p-5", className)}
      aria-hidden="true"
    >
      <div className="flex flex-col gap-1.5">
        <Skeleton className="h-5 w-64 max-w-full" />
        <Skeleton className="h-4 w-80 max-w-full" />
      </div>
      <div className="flex gap-2">
        <Skeleton className="h-10 w-48 max-w-full" />
        <Skeleton className="h-10 w-32" />
      </div>
    </div>
  )
}

export { DecisionCard, DecisionActions, DecisionCardSkeleton }
