"use client"

import * as React from "react"

import { Input } from "@/components/ui/input"
import { formatMoneyDisplay, formatMoneyEditing, parseGermanMoney } from "@/lib/money-input"

/**
 * Euro amount field in German format (glossary-de.md §7): shows "1.497,00 €",
 * edits as "1.497,00". `onValueChange` gets euros, or `null` while the text is
 * not an amount (the field is then marked invalid; the caller shows why).
 */
function MoneyInput({
  value,
  onValueChange,
  onFocus,
  onBlur,
  ...props
}: Omit<React.ComponentProps<typeof Input>, "value" | "onChange" | "type"> & {
  value: number | null
  onValueChange: (value: number | null) => void
}) {
  const [draft, setDraft] = React.useState<string | null>(null)
  const editingNow = draft !== null
  const shown = editingNow ? draft : value === null ? "" : formatMoneyDisplay(value)

  return (
    <Input
      {...props}
      type="text"
      inputMode="decimal"
      autoComplete="off"
      value={shown}
      aria-invalid={props["aria-invalid"] || (editingNow && parseGermanMoney(draft) === null) || undefined}
      onFocus={(event) => {
        setDraft(value === null ? "" : formatMoneyEditing(value))
        onFocus?.(event)
      }}
      onChange={(event) => {
        setDraft(event.target.value)
        onValueChange(parseGermanMoney(event.target.value))
      }}
      onBlur={(event) => {
        // Keep text that is not an amount, so staff see what to correct.
        if (draft === null || parseGermanMoney(draft) !== null) setDraft(null)
        onBlur?.(event)
      }}
    />
  )
}

export { MoneyInput }
