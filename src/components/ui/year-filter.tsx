"use client"

import { cn } from "@/lib/utils"

function YearFilter({
  years,
  selected,
  onSelect,
  className,
}: {
  years: string[]
  selected: string | null
  onSelect: (year: string) => void
  className?: string
}) {
  if (years.length === 0) return null
  return (
    <div className={cn("flex flex-wrap items-center gap-2", className)}>
      <span className="text-label font-medium text-text-secondary">Jahr:</span>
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
                "h-8 rounded-full border px-3.5 text-label font-medium whitespace-nowrap tabular-nums transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background",
                active
                  ? "border-primary-border bg-primary-soft text-primary"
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
