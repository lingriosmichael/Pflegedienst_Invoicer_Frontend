// Run with `npm test` (node --test, Node ≥ 22.18 strips the types).
import { test } from "node:test"
import assert from "node:assert/strict"

import {
  coveredProblem,
  formatQuantity,
  isValidQuantity,
  lineTotal,
  parseQuantity,
  previewAmounts,
  refreshSavedLines,
  round2,
  servicesQueryKey,
} from "./services-edit.ts"

// Invented lines and amounts.
const lines = [
  { quantity_value: 2, unit_price: 25.5, line_total: 51 },
  { quantity_value: 1.5, unit_price: 33.33, line_total: lineTotal(1.5, 33.33) },
]

test("line total rounds to cents", () => {
  assert.equal(lineTotal(1.5, 33.33), 50)
  assert.equal(lineTotal(3, 0.1), 0.3)
})

test("SGB XI: 6 % Investitionskosten, Leistungspaket on top", () => {
  const p = previewAmounts({ lines, covered: 60, eventType: "SGBXI", packet: 40 })
  assert.equal(p.serviceTotal, 101)
  assert.equal(p.investment, 6.06)
  assert.equal(p.amountOwed, 47.06)
  assert.equal(p.invoiceAmount, 87.06)
})

test("Kasse pays more than total plus costs: never below 0", () => {
  const p = previewAmounts({ lines, covered: 101, eventType: "SGBXI", packet: 0 })
  assert.equal(p.amountOwed, 6.06)
  const none = previewAmounts({ lines: [], covered: 0, eventType: "SGBXI", packet: 40 })
  assert.equal(none.invoiceAmount, 40)
})

test("Entlastungsleistung stays covered until RZH", () => {
  const p = previewAmounts({ lines, covered: 0, eventType: "Entleistung", packet: 0 })
  assert.equal(p.investment, 0)
  assert.equal(p.amountOwed, 0)
})

test("covered field and quantity checks in German", () => {
  assert.equal(coveredProblem(null, 100), "Bitte geben Sie einen Betrag wie 1.497,00 ein.")
  assert.equal(coveredProblem(100.01, 100), "Der Betrag der Kasse darf die Leistungssumme nicht übersteigen.")
  assert.equal(coveredProblem(100, 100), null)
  assert.equal(isValidQuantity(0), true)
  assert.equal(isValidQuantity(-1), false)
  assert.equal(isValidQuantity(Number.NaN), false)
})

test("saving in the dialog reloads the open lines panel of the same invoice (N1)", () => {
  const invalidated: (readonly unknown[])[] = []
  const client = { invalidateQueries: (filters: { queryKey: readonly unknown[] }) => invalidated.push(filters.queryKey) }
  refreshSavedLines(client, "bd_beispiel_1")
  // The panel and the dialog read the same cache entry, so the panel cannot write its older copy back.
  assert.deepEqual(invalidated, [servicesQueryKey("bd_beispiel_1")])
  assert.deepEqual(servicesQueryKey("bd_beispiel_1"), ["billing-detail-services", "bd_beispiel_1"])
})

test("cents round half-up like the backend (fe9 #5)", () => {
  // Backend: Decimal(str(0.5 * 2.01)) = 1.005 -> 1.01; Math.round gave 1.00.
  assert.equal(lineTotal(0.5, 2.01), 1.01)
  // Backend: str(3 * 1.115) = 3.3449999999999998 -> 3.34; toFixed-based rounding gave 3.35.
  assert.equal(lineTotal(3, 1.115), 3.34)
  assert.equal(round2(2.675), 2.68)
  assert.equal(round2(-1.005), -1.01)
  assert.equal(round2(12), 12)
  assert.equal(round2(1e-7), 0)
})

test("Menge accepts a comma and shows one (fe9 #12)", () => {
  assert.equal(parseQuantity("1,5"), 1.5)
  assert.equal(parseQuantity(" 2 "), 2)
  assert.equal(parseQuantity("0.5"), 0.5)
  assert.ok(Number.isNaN(parseQuantity("")))
  assert.ok(Number.isNaN(parseQuantity("1,")))
  assert.ok(Number.isNaN(parseQuantity("-1")))
  assert.ok(Number.isNaN(parseQuantity("1.000,5")))
  assert.equal(formatQuantity(1.5), "1,5")
  assert.equal(formatQuantity(Number.NaN), "")
})
