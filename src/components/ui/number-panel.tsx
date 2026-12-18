import * as React from "react"
import Link from "next/link"
import { ChevronRight } from "lucide-react"

import { cn } from "@/lib/utils"
import { Skeleton } from "@/components/ui/skeleton"

interface NumberPanelItem {
  label: string
  /** Formatted value; `null` renders "–" with the hint "Nicht verfügbar". */
  value: number | string | null
  hint?: React.ReactNode
  /** Plain-text hint for the link's accessible name when `hint` is not a string. */
  hintText?: string
  href?: string
  /** `warning` adds a decorative amber dot; the hint carries the meaning. */
  tone?: "default" | "warning"
  /**
   * The warning part of the hint ("3 überfällig"). Below sm the hint is hidden
   * to fit the 2 × 2 grid (D4); this short line stays, so a phone still warns.
   */
  warning?: string | null
  isLoading?: boolean
}

const countFormat = new Intl.NumberFormat("de-DE")

function formatValue(value: NumberPanelItem["value"]): string {
  if (value === null) return "–"
  return typeof value === "number" ? countFormat.format(value) : value
}

function Cell({ item }: { item: NumberPanelItem }) {
  const unavailable = !item.isLoading && item.value === null
  const hint = unavailable ? "Nicht verfügbar" : item.hint
  const body = (
    <>
      <span className="flex items-center gap-2 text-label font-medium text-text-secondary">
        {item.tone === "warning" && <span className="size-1.5 shrink-0 rounded-full bg-amber" aria-hidden="true" />}
        {item.label}
      </span>
      {item.isLoading ? (
        <Skeleton className="mt-2 h-9 w-16" />
      ) : (
        <span className="mt-2 font-heading text-display font-semibold text-text-primary tabular-nums">
          {formatValue(item.value)}
        </span>
      )}
      {/* D4: below sm only value + label (and any warning), so four figures fit in a 2 × 2 grid. */}
      <div className="mt-1.5 min-h-[1.125rem] text-label text-text-secondary max-sm:hidden">
        {item.isLoading ? <Skeleton className="h-4 w-32" /> : hint}
      </div>
      {!item.isLoading && (unavailable || item.warning) && (
        <div
          className={cn(
            "mt-1 text-label sm:hidden",
            unavailable ? "text-text-secondary" : "font-medium text-warning-foreground"
          )}
        >
          {unavailable ? "Nicht verfügbar" : item.warning}
        </div>
      )}
    </>
  )

  const cellClass = "relative flex flex-col px-4 py-4 sm:px-6 sm:py-6"

  if (item.href) {
    const hintLabel = unavailable ? "Nicht verfügbar" : (item.hintText ?? (typeof item.hint === "string" ? item.hint : ""))
    return (
      <Link
        href={item.href}
        aria-label={[`${item.label}: ${formatValue(item.value)}`, hintLabel].filter(Boolean).join(", ")}
        className={cn(
          cellClass,
          "transition-colors hover:bg-surface-hover focus-visible:z-10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-surface motion-reduce:transition-none"
        )}
      >
        {body}
        <ChevronRight className="absolute top-4 right-4 size-4 text-text-secondary sm:top-5 sm:right-5" strokeWidth={1.75} aria-hidden="true" />
      </Link>
    )
  }

  return <div className={cellClass}>{body}</div>
}

/**
 * 2–4 key figures in one panel, split by 1 px dividers (components.md §3).
 * Below lg two columns (value + label only below sm).
 */
function NumberPanel({ items, className }: { items: NumberPanelItem[]; className?: string }) {
  return (
    <div
      data-slot="number-panel"
      className={cn(
        // D4: two columns from the smallest width (a 2 × 2 grid on a phone), all in one row from lg.
        "panel grid grid-cols-2 overflow-hidden",
        items.length === 3 && "lg:grid-cols-3",
        items.length >= 4 && "lg:grid-cols-4",
        // Dividers: vertical between columns, horizontal between rows.
        "[&>*]:border-border-subtle [&>*:nth-child(2n)]:border-l [&>*:nth-child(n+3)]:border-t",
        items.length >= 3 && "lg:[&>*]:border-t-0 lg:[&>*:not(:first-child)]:border-l",
        className
      )}
    >
      {items.map((item) => (
        <Cell key={item.label} item={item} />
      ))}
    </div>
  )
}

export { NumberPanel }
export type { NumberPanelItem }
