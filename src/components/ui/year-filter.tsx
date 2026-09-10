"use client"

import { cn } from "@/lib/utils"

function YearFilter({
  years,
  selected,
  onSelect,
  accent = "magenta",
  className,
}: {
  years: string[]
  selected: string | null
  onSelect: (year: string) => void
  accent?: "magenta" | "orange"
  className?: string
}) {
  if (years.length === 0) return null
  return (
    <div className={cn("flex flex-wrap items-center gap-2", className)}>
      <span className="text-sm font-semibold text-text-secondary">Jahr:</span>
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Jahr auswählen">
        {years.map((year) => {
          const active = selected === year
          return (
            <button
              key={year}
              type="button"
              aria-pressed={active}
              onClick={() => onSelect(year)}
              className={cn(
                "rounded-full border px-3.5 py-1 text-xs font-semibold whitespace-nowrap transition-all focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                active
                  ? accent === "orange"
                    ? "border-amber/30 bg-amber-soft text-amber"
                    : "border-primary-border bg-primary-soft text-primary"
                  : "border-border-default bg-surface text-text-secondary hover:border-border-strong hover:text-foreground"
              )}
            >
              {year}
            </button>
          )
        })}
      </div>
    </div>
  )
}

export { YearFilter }
