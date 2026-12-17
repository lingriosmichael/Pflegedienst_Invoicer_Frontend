import { test } from "node:test"
import assert from "node:assert/strict"

import { resolveClosingMonth, resolveBillingMonth, unavailableMonthNote } from "./billing-month.ts"

const DEC_17 = new Date(2026, 11, 17)

test("M9: a future month in the URL gets a note instead of a silent switch", () => {
  const shown = resolveClosingMonth("122026", DEC_17)
  assert.equal(shown, "112026")
  assert.equal(unavailableMonthNote("122026", shown), "Dezember 2026 ist noch nicht verfügbar. Angezeigt: November 2026.")
})

test("M9: an unknown value in the URL gets a note", () => {
  const shown = resolveBillingMonth("132026", DEC_17)
  assert.equal(shown, "112026")
  assert.equal(unavailableMonthNote("132026", shown), "„132026“ ist kein Abrechnungsmonat. Angezeigt: November 2026.")
  assert.equal(unavailableMonthNote("x".repeat(30), shown), `„${"x".repeat(20)}…“ ist kein Abrechnungsmonat. Angezeigt: November 2026.`)
})

test("M9: no note without ?monat= or for the month that is shown", () => {
  assert.equal(unavailableMonthNote(null, "112026"), null)
  assert.equal(unavailableMonthNote("", "112026"), null)
  assert.equal(unavailableMonthNote("102026", resolveClosingMonth("102026", DEC_17)), null)
  // The dashboard and "Rechnungen" may show the current month; "Monat abschließen" may not.
  assert.equal(unavailableMonthNote("122026", resolveBillingMonth("122026", DEC_17)), null)
})
