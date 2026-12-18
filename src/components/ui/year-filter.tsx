"use client"

import { LabeledSelect } from "@/components/ui/labeled-select"

/** Year picker of the Auswertungen (review A4): the same select as "Leistungsart". */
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
    <LabeledSelect
      label="Jahr"
      value={selected ?? years[0]}
      options={years.map((year) => ({ value: year, label: year }))}
      onChange={onSelect}
      className={className}
      contentClassName="min-w-32"
    />
  )
}

export { YearFilter }
