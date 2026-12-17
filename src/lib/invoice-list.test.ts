// Run with `npm test` (node --test, Node ≥ 22.18 strips the types).
import { test } from "node:test"
import assert from "node:assert/strict"

import type { InvoiceListTotals, InvoiceStatusCode } from "./api"
import {
  chipCount,
  hasActiveFilter,
  invoiceApiParams,
  invoiceListHref,
  invoicesHref,
  isNumberSearch,
  markSentMessage,
  parseInvoiceFilters,
  reasonSummary,
  sendBlocker,
  summaryLine,
} from "./invoice-list.ts"

const DEC_17 = new Date(2026, 11, 17)
const params = (query: string) => new URLSearchParams(query)

function totals(counts: Partial<Record<InvoiceStatusCode, number>>, amountCents: number, count?: number): InvoiceListTotals {
  const codes: InvoiceStatusCode[] = ["draft", "issued", "issue_failed", "sent", "overdue", "paid", "covered_insurance", "not_needed", "awaiting_reconciliation", "no_status"]
  const byStatus = Object.fromEntries(codes.map((code) => [code, { count: counts[code] ?? 0, amount_cents: 0 }])) as InvoiceListTotals["by_status"]
  const total = count ?? Object.values(counts).reduce((sum, n) => sum + (n ?? 0), 0)
  return { count: total, amount_cents: amountCents, by_status: byStatus }
}

test("without ?monat= the list opens last month; December is offered as a deep link", () => {
  assert.equal(parseInvoiceFilters(params(""), DEC_17).month, "112026")
  assert.equal(parseInvoiceFilters(params("monat=alle"), DEC_17).month, "alle")
  assert.equal(parseInvoiceFilters(params("monat=092026"), DEC_17).month, "092026")
  // Future and malformed months fall back to last month.
  assert.equal(parseInvoiceFilters(params("monat=012027"), DEC_17).month, "112026")
  assert.equal(parseInvoiceFilters(params("monat=11-2026"), DEC_17).month, "112026")
})

test("Übersicht link ?monat=…&status=ausgestellt selects the Ausgestellt chip", () => {
  const filters = parseInvoiceFilters(params("monat=112026&status=ausgestellt"), DEC_17)
  assert.equal(filters.status, "ausgestellt")
  assert.equal(invoiceApiParams(filters).get("status"), "issued")
  // Unknown values are ignored, never sent to the backend.
  const odd = parseInvoiceFilters(params("status=bezahlt_alt&art=pflege&seite=-3"), DEC_17)
  assert.equal(odd.status, null)
  assert.equal(odd.art, null)
  assert.equal(odd.page, 1)
})

test("filters round-trip through the URL, defaults are left out", () => {
  const filters = parseInvoiceFilters(params("monat=112026&art=entlastung&q=Beispiel&patient=pat_ab12&nur_rechnungen=nein&seite=2"), DEC_17)
  assert.deepEqual(filters, {
    month: "112026", status: null, art: "entlastung", q: "Beispiel", patientId: "pat_ab12", onlyInvoices: false, page: 2,
  })
  assert.equal(invoiceListHref(filters), "/rechnungen?monat=112026&art=entlastung&q=Beispiel&patient=pat_ab12&nur_rechnungen=nein&seite=2")
  assert.equal(invoiceListHref({ ...filters, art: null, q: "  ", patientId: null, onlyInvoices: true, page: 1 }), "/rechnungen?monat=112026")
})

test("API query: month, patient, Nur Rechnungen; the CSV has no page", () => {
  const filters = parseInvoiceFilters(params("monat=alle&patient=42&seite=3"), DEC_17)
  const api = invoiceApiParams(filters)
  assert.equal(api.get("abrechnungsmonat"), "alle")
  assert.equal(api.get("patient_id"), "42")
  assert.equal(api.get("nur_rechnungen"), "true")
  assert.equal(api.get("page"), "3")
  assert.equal(invoiceApiParams(filters, { page: null }).has("page"), false)
  assert.equal(invoiceApiParams(filters, { page: 1, pageSize: 500 }).get("page_size"), "500")
})

test("patient link and the Rechnungsverwaltung redirect", () => {
  assert.equal(invoicesHref({ patientId: "pat_ab12" }), "/rechnungen?monat=alle&patient=pat_ab12")
  assert.equal(invoicesHref({ patientId: 7, month: "102026" }), "/rechnungen?monat=102026&patient=7")
  assert.equal(invoicesHref({ month: "112026" }), "/rechnungen?monat=112026")
  assert.equal(invoicesHref({ month: "kaputt" }), "/rechnungen")
  assert.equal(invoicesHref(), "/rechnungen")
})

test("digits only is a number search", () => {
  assert.equal(isNumberSearch("900033"), true)
  assert.equal(isNumberSearch(" 900 033 "), true)
  assert.equal(isNumberSearch("Beispiel"), false)
  assert.equal(isNumberSearch("9000a"), false)
  assert.equal(isNumberSearch(""), false)
})

test("empty state: a filter beyond the month", () => {
  const base = parseInvoiceFilters(params("monat=112026"), DEC_17)
  assert.equal(hasActiveFilter(base), false)
  assert.equal(hasActiveFilter({ ...base, onlyInvoices: false }), true)
  assert.equal(hasActiveFilter({ ...base, q: "Erika" }), true)
})

test("summary line and chip counts (spec example)", () => {
  const t = totals({ issued: 40, sent: 10, overdue: 2, paid: 2 }, 481240)
  assert.equal(
    summaryLine({ scope: "November 2026", totals: t, statusFiltered: false }),
    "November 2026 · 54 Rechnungen · 4.812,40\u00a0€ · 40 ausgestellt · 12 versendet · 2 bezahlt"
  )
  assert.equal(chipCount(t, null), 54)
  assert.equal(chipCount(t, "versendet"), 10)
  assert.equal(chipCount(t, "ueberfaellig"), 2)
  assert.equal(chipCount(undefined, null), null)
  const one = totals({ issued: 1 }, 12345, 1)
  assert.equal(summaryLine({ scope: "Oktober 2026", totals: one, statusFiltered: true }), "Oktober 2026 · 1 Rechnung · 123,45\u00a0€")
})

test("only issued invoices with a current PDF can be marked sent", () => {
  assert.equal(sendBlocker({ status: "issued", pdf_available: true }), null)
  assert.equal(sendBlocker({ status: "issued", pdf_available: false }), "pdf_outdated")
  assert.equal(sendBlocker({ status: "draft", pdf_available: false }), "draft")
  assert.equal(sendBlocker({ status: "overdue", pdf_available: true }), "already_sent")
  assert.equal(sendBlocker({ status: "paid", pdf_available: true }), "already_paid")
  assert.equal(sendBlocker({ status: "covered_insurance", pdf_available: false }), "not_an_invoice")
})

test("bulk result message (spec states)", () => {
  assert.equal(markSentMessage(12, []), "12 Rechnungen als versendet markiert.")
  assert.equal(markSentMessage(1, []), "1 Rechnung als versendet markiert.")
  assert.equal(
    markSentMessage(10, ["already_paid", "already_paid"]),
    "10 Rechnungen als versendet markiert, 2 nicht (bereits bezahlt)."
  )
  assert.equal(
    markSentMessage(11, ["already_sent"]),
    "11 Rechnungen als versendet markiert, 1 nicht (bereits versendet)."
  )
  assert.equal(reasonSummary(["draft", "already_sent", "draft"]), "2 noch nicht ausgestellt, 1 bereits versendet")
  assert.equal(markSentMessage(0, ["something_new"]), "0 Rechnungen als versendet markiert, 1 nicht (inzwischen geändert).")
})
