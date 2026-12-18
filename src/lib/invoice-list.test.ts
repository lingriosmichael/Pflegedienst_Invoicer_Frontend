// Run with `npm test` (node --test, Node ≥ 22.18 strips the types).
import { test } from "node:test"
import assert from "node:assert/strict"

import type { InvoiceListTotals, InvoiceStatusCode } from "./api"
import {
  canMarkPaid,
  compactPeriod,
  rowStand,
  chipCount,
  hasActiveFilter,
  invoiceApiParams,
  invoiceListHref,
  invoicesHref,
  isNumberSearch,
  markPaidQuestion,
  markSentMessage,
  panelPdfAction,
  parseInvoiceFilters,
  reasonSummary,
  rowPdfAction,
  skipRowLabel,
  sendBlocker,
  summaryLine,
} from "./invoice-list.ts"

const DEC_17 = new Date(2026, 11, 17)
const params = (query: string) => new URLSearchParams(query)

function totals(counts: Partial<Record<InvoiceStatusCode, number>>, amountCents: number, count?: number): InvoiceListTotals {
  const codes: InvoiceStatusCode[] = ["draft", "issued", "issue_failed", "sent", "overdue", "paid", "covered_insurance", "not_needed", "awaiting_reconciliation", "cancelled", "storno", "no_status"]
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
    "November 2026 · 54 Rechnungen · 4.812,40\u00a0€ · 40 ausgestellt · 10 versendet · 2 überfällig · 2 bezahlt"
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

test("summary line counts versendet and überfällig apart, like the chips (N5)", () => {
  const t = totals({ sent: 2, overdue: 1 }, 30000)
  assert.equal(summaryLine({ scope: "Oktober 2026", totals: t, statusFiltered: false }), "Oktober 2026 · 3 Rechnungen · 300,00\u00a0€ · 2 versendet · 1 überfällig")
  assert.equal(chipCount(t, "versendet"), 2)
  assert.equal(chipCount(t, "ueberfaellig"), 1)
})

test("a number search ignores the status and Art chips, so it always finds the row (N4)", () => {
  const filters = parseInvoiceFilters(params("monat=112026&status=ausgestellt&art=sgbxi&q=900033"), DEC_17)
  const api = invoiceApiParams(filters)
  assert.equal(api.get("q"), "900033")
  assert.equal(api.get("status"), null)
  assert.equal(api.get("art"), null)
  // The chips stay in the URL for when the search is cleared.
  assert.equal(invoiceListHref(filters), "/rechnungen?monat=112026&status=ausgestellt&art=sgbxi&q=900033")
  // A name search keeps them.
  const byName = invoiceApiParams({ ...filters, q: "Beispiel" })
  assert.equal(byName.get("status"), "issued")
  assert.equal(byName.get("art"), "sgbxi")
})

// ---------- B1: "Als bezahlt markieren" kept as a one-row action ----------

test("only a sent invoice (overdue included) can be marked paid", () => {
  assert.equal(canMarkPaid({ status: "sent", invoice_number: 900033 }), true)
  assert.equal(canMarkPaid({ status: "overdue", invoice_number: 900033 }), true)
  for (const status of ["draft", "issued", "issue_failed", "paid", "covered_insurance", "not_needed", "awaiting_reconciliation", "cancelled", "storno", "no_status"] as const) {
    assert.equal(canMarkPaid({ status, invoice_number: status === "draft" ? null : 900033 }), false, status)
  }
  assert.equal(canMarkPaid({ status: "sent", invoice_number: null }), false)
})

test("the paid confirmation names invoice and patient", () => {
  assert.equal(
    markPaidQuestion({ invoice_number: 900033, patient_name: "Beispiel, Erika" }),
    "Rechnung 900033 (Beispiel, Erika) als bezahlt markieren?"
  )
  assert.equal(markPaidQuestion({ invoice_number: 900034, patient_name: null }), "Rechnung 900034 als bezahlt markieren?")
})

// ---------- B2/B3: PDF actions on the row and in the panel ----------

const row = (patch: Partial<Parameters<typeof rowPdfAction>[0]>) =>
  ({ status: "issued", invoice_number: 900033, pdf_state: "current", locked: false, ...patch }) as Parameters<typeof rowPdfAction>[0]

test("an outdated, unlocked PDF offers 'PDF neu erstellen' on the row (B2)", () => {
  assert.equal(rowPdfAction(row({ pdf_state: "outdated" })), "regenerate")
  assert.equal(rowPdfAction(row({ pdf_state: "current" })), null)
  // Sent and paid invoices are locked (V7): no new PDF.
  assert.equal(rowPdfAction(row({ status: "sent", pdf_state: "outdated", locked: true })), null)
})

test("only issued invoices get a new PDF; failed ones are issued again with their number (money-trust N1, fe10 N7)", () => {
  // A numbered row that became covered: the backend refuses the PDF, so no button leads there.
  assert.equal(rowPdfAction(row({ status: "covered_insurance", pdf_state: "outdated" })), null)
  assert.equal(rowPdfAction(row({ status: "issue_failed", pdf_state: "none" })), "retry_issue")
  assert.equal(rowPdfAction(row({ status: "issue_failed", pdf_state: "none", locked: true })), null)
  assert.equal(panelPdfAction({ invoice_number: 900033, pdf_state: "outdated", locked: false, billing_status: "covered_insurance" }), null)
})

test("a draft is never issued from the list; it links to step 4 instead (B3)", () => {
  assert.equal(rowPdfAction(row({ status: "draft", invoice_number: null, pdf_state: "none" })), "issue_in_closing")
  // Rows without a number that are no invoice ("Nur Rechnungen" off) get nothing.
  assert.equal(rowPdfAction(row({ status: "covered_insurance", invoice_number: null, pdf_state: "none" })), null)
  // The lines panel has no "PDF erstellen" without a number: that click would allocate one.
  assert.equal(panelPdfAction({ invoice_number: null, pdf_state: "none", locked: false, billing_status: "invoice_needed" }), null)
  assert.equal(panelPdfAction({ invoice_number: undefined, pdf_state: "none", locked: false, billing_status: "invoice_needed" }), null)
})

test("with a number the panel creates or recreates the PDF; the number stays", () => {
  // "Ausstellung fehlgeschlagen": the number exists, the PDF does not.
  assert.equal(panelPdfAction({ invoice_number: 900033, pdf_state: "none", locked: false, billing_status: "invoice_needed" }), "create")
  assert.equal(panelPdfAction({ invoice_number: 900033, pdf_state: "missing", locked: false, billing_status: "invoice_needed" }), "create")
  assert.equal(panelPdfAction({ invoice_number: 900033, pdf_state: "current", locked: false, billing_status: "invoice_needed" }), "recreate")
  assert.equal(panelPdfAction({ invoice_number: 900033, pdf_state: "outdated", locked: false, billing_status: "invoice_needed" }), "recreate")
  assert.equal(panelPdfAction({ invoice_number: 900033, pdf_state: "current", locked: true, billing_status: "invoice_needed" }), null)
})

test("a left-out row without a number is a draft only when that is the reason (fe10 N11)", () => {
  assert.equal(skipRowLabel({ invoice_number: 900033, reason: "already_sent" }), "Rechnung 900033")
  assert.equal(skipRowLabel({ invoice_number: null, reason: "draft" }), "Entwurf")
  assert.equal(skipRowLabel({ invoice_number: null, reason: "not_found" }), "Eintrag")
})

test("Storno: chips for Storniert and Stornorechnung, net total, no Versendet for either", () => {
  const filters = parseInvoiceFilters(params("monat=112026&status=stornorechnung"), DEC_17)
  assert.equal(filters.status, "stornorechnung")
  assert.equal(invoiceApiParams(filters).get("status"), "storno")
  assert.equal(invoiceApiParams(parseInvoiceFilters(params("monat=112026&status=storniert"), DEC_17)).get("status"), "cancelled")
  const t = totals({ issued: 2, cancelled: 1, storno: 1 }, 40000)
  assert.equal(chipCount(t, "storniert"), 1)
  assert.equal(chipCount(t, "stornorechnung"), 1)
  // The amount is the backend's net total: the Stornorechnung's negative amount is already in it.
  assert.equal(
    summaryLine({ scope: "November 2026", totals: t, statusFiltered: false }),
    "November 2026 · 4 Rechnungen · 400,00\u00a0€ · 2 ausgestellt · 1 storniert · 1 Stornorechnung"
  )
  assert.equal(sendBlocker({ status: "cancelled", pdf_available: true }), "cancelled")
  assert.equal(sendBlocker({ status: "storno", pdf_available: true }), "storno_document")
  assert.equal(markSentMessage(1, ["cancelled", "storno_document"]), "1 Rechnung als versendet markiert, 2 nicht (storniert, Stornorechnung).")
  // Locked: no new PDF and no issuing from the row.
  assert.equal(rowPdfAction({ status: "cancelled", invoice_number: 4711, pdf_state: "current", locked: true }), null)
  assert.equal(rowPdfAction({ status: "storno", invoice_number: 4791, pdf_state: "missing", locked: true }), null)
})

test("V1: Leistungszeitraum on one line", () => {
  assert.equal(compactPeriod("01.11.2026", "30.11.2026"), "01.–30.11.2026")
  assert.equal(compactPeriod("15.10.2026", "14.11.2026"), "15.10.–14.11.2026")
  assert.equal(compactPeriod("15.12.2025", "14.01.2026"), "15.12.2025–14.01.2026")
  assert.equal(compactPeriod("03.11.2026", "03.11.2026"), "03.11.2026")
})

test("V1: Stand shows the latest step", () => {
  assert.deepEqual(rowStand({ issued_at: "2026-09-10", sent_at: "2026-09-12", paid_at: null }), { label: "versendet", at: "2026-09-12" })
  // Bezahlt has its own column: a paid invoice's Stand stays "versendet".
  assert.deepEqual(rowStand({ issued_at: "2026-09-10", sent_at: "2026-09-12", paid_at: "2026-10-01" }), { label: "versendet", at: "2026-09-12" })
  assert.deepEqual(rowStand({ issued_at: "2026-09-10", sent_at: null, paid_at: null }), { label: "ausgestellt", at: "2026-09-10" })
  assert.equal(rowStand({ issued_at: null, sent_at: null, paid_at: null }), null)
})
