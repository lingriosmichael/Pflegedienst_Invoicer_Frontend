// Run with `npm test`. Synthetic entries only.
import { test } from "node:test"
import assert from "node:assert/strict"

import type { SamePeriodEntry } from "./api.ts"
import { conflictAccountLabel, conflictPeriod, entryFileName, keepBlockedText, lineKey } from "./same-period.ts"

function entry(id: string, overrides: Partial<SamePeriodEntry> = {}): SamePeriodEntry {
  return {
    care_event_id: id,
    flagged: false,
    source_import_id: null,
    file_display_name: `Abrechnung November ${id}.pdf`,
    sum_total_cents: 10000,
    sum_covered_cents: 8000,
    services: [{ service_code: "31", service_description: "Große Morgentoilette", quantity_value: 4, line_total_cents: 10000 }],
    billing_detail_id: null,
    billing_status: null,
    invoice_number: null,
    can_discard: true,
    discard_blocked_reason: null,
    ...overrides,
  }
}

test("labels: account by event type, file name or 'frühere Datei'", () => {
  assert.equal(conflictAccountLabel("SGBXI"), "SGB\u00a0XI")
  assert.equal(conflictAccountLabel("Entleistung"), "Entlastungsleistung")
  assert.equal(conflictAccountLabel(null), "Pflegekonto unbekannt")
  assert.equal(entryFileName({ file_display_name: "Teil 2.pdf" }), "Teil 2.pdf")
  assert.equal(entryFileName({ file_display_name: null }), "frühere Datei")
})

test("lines compare by code, quantity and line total", () => {
  const a = entry("Teil 1").services[0]
  assert.equal(lineKey(a), lineKey({ ...a, service_description: "anders geschrieben" }))
  assert.notEqual(lineKey(a), lineKey({ ...a, quantity_value: 3 }))
  assert.notEqual(lineKey(a), lineKey({ ...a, line_total_cents: 7500 }))
})

test("an entry can only be kept when every other entry can be removed", () => {
  const first = entry("Teil 1", { can_discard: false, discard_blocked_reason: "invoice_issued", invoice_number: "900041" })
  const second = entry("Teil 2", { flagged: true })
  const both = [first, second]
  assert.equal(keepBlockedText(first, both), null)
  assert.equal(keepBlockedText(second, both), "Der Eintrag aus Abrechnung November Teil 1.pdf hat eine ausgestellte Rechnung und bleibt.")
  assert.equal(keepBlockedText(second, [entry("Teil 1"), second]), null)
})

test("period: German dates, never the ISO date the backend sends (review PR 15, N1)", () => {
  assert.equal(conflictPeriod({ period_start_date: "2026-05-01", period_end_date: "2026-05-31" }), "01.05.2026 – 31.05.2026")
  assert.equal(conflictPeriod({ period_start_date: "01.05.26", period_end_date: "31.05.26" }), "01.05.2026 – 31.05.2026")
  assert.equal(conflictPeriod({ period_start_date: "2026-05-01", period_end_date: null }), "01.05.2026")
  assert.equal(conflictPeriod({ period_start_date: null, period_end_date: null }), null)
})
