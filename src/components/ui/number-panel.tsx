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
      <div className="mt-1.5 min-h-[1.125rem] text-label text-text-secondary">
        {item.isLoading ? <Skeleton className="h-4 w-32" /> : hint}
      </div>
    </>
  )

  const cellClass = "relative flex flex-col px-6 py-6"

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
        <ChevronRight className="absolute top-5 right-5 size-4 text-text-secondary" strokeWidth={1.75} aria-hidden="true" />
      </Link>
    )
  }

  return <div className={cellClass}>{body}</div>
}

/**
 * 2–4 key figures in one panel, split by 1 px dividers (components.md §3).
 * Below lg two columns, below sm one column.
 */
function NumberPanel({ items, className }: { items: NumberPanelItem[]; className?: string }) {
  return (
    <div
      data-slot="number-panel"
      className={cn(
        "panel grid grid-cols-1 overflow-hidden sm:grid-cols-2",
        items.length === 3 && "lg:grid-cols-3",
        items.length >= 4 && "lg:grid-cols-4",
        // Dividers: horizontal between stacked cells, vertical between columns.
        "[&>*]:border-border-subtle [&>*:not(:first-child)]:border-t",
        "sm:[&>*:nth-child(2n)]:border-l sm:[&>*:nth-child(2)]:border-t-0",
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
