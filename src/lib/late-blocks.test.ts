// Run with `npm test` (node --test, Node ≥ 22.18 strips the types).
import { test } from "node:test"
import assert from "node:assert/strict"

import type { LateBlockConflict, NachberechnungView, ResolvedLateBlock } from "./api"
import {
  existingInvoiceText,
  figuresOf,
  kassenanteilProblem,
  lateBlockRefusal,
  nachberechnungBadge,
  nachberechnungTitle,
  nachberechnungToast,
  closedToast,
  openHeading,
  prefillKassenanteilCents,
  privatanteilCents,
  resolvedText,
  serviceMonthText,
} from "./late-blocks.ts"

const NBSP = "\u00a0"
const euro = (text: string) => text.replace(/\u00a0/g, " ")

// Invented block (no real patient data): T = 176,80 €, RZH C = 150,00 €, 6 % = 10,61 €.
function block(patch: Partial<LateBlockConflict> = {}): LateBlockConflict {
  return {
    care_event_id: "ce_late_1",
    patient_name: "Muster, Hans",
    period_start_date: "05.08.26",
    period_end_date: "20.08.26",
    sum_total: 176.8,
    service_month: "082026",
    existing_care_event_ids: ["ce_regular"],
    existing_invoice_numbers: [4711],
    patient_id: "pat_1",
    invoicing_month: "112026",
    service_month_label: "August 2026",
    sum_total_cents: 17680,
    rzh_kassenanteil_cents: 15000,
    investment_cost_cents: 1061,
    amount_owed_cents: 3741,
    reference_billing_detail_id: "bd_regular",
    reference_invoice_number: 4711,
    reference_invoice_date: "03.09.2026",
    ...patch,
  }
}

function view(patch: Partial<NachberechnungView> = {}): NachberechnungView {
  return {
    service_month: "082026",
    service_month_label: "August 2026",
    reference_billing_detail_id: "bd_regular",
    reference_invoice_number: 4711,
    reference_invoice_date: "03.09.2026",
    kassenanteil_cents: 15000,
    rzh_kassenanteil_cents: 15000,
    ...patch,
  }
}

function resolved(patch: Partial<ResolvedLateBlock> = {}): ResolvedLateBlock {
  return {
    care_event_id: "ce_late_1",
    billing_detail_id: "bd_late",
    outcome: "nachberechnung",
    patient_id: "pat_1",
    patient_name: "Muster, Hans",
    period_start_date: "05.08.26",
    period_end_date: "20.08.26",
    service_month: "082026",
    invoice_number: null,
    billing_status: "invoice_needed",
    amount_cents: 3741,
    nachberechnung: view(),
    reason: null,
    actor: "admin",
    resolved_at: "2026-12-17T10:00:00+01:00",
    ...patch,
  }
}

test("Privatanteil = T − C + Investitionskosten, matching the backend's amount_owed_cents for the RZH value", () => {
  const figures = figuresOf(block())
  assert.equal(privatanteilCents(figures, 15000), block().amount_owed_cents)
  assert.equal(privatanteilCents(figures, 0), 17680 + 1061)
  assert.equal(privatanteilCents(figures, 17680), 1061)
})

test("prefill is the RZH Kassenanteil, kept inside 0 … T", () => {
  assert.equal(prefillKassenanteilCents(figuresOf(block())), 15000)
  assert.equal(prefillKassenanteilCents(figuresOf(block({ rzh_kassenanteil_cents: 20000 }))), 17680)
  assert.equal(prefillKassenanteilCents(figuresOf(block({ rzh_kassenanteil_cents: -5 }))), 0)
})

test("an older backend without the cent fields falls back to sum_total", () => {
  const figures = figuresOf(block({ sum_total_cents: undefined, rzh_kassenanteil_cents: undefined, investment_cost_cents: undefined }))
  assert.deepEqual(figures, { totalCents: 17680, rzhKassenanteilCents: 0, investmentCents: 1061 })
})

test("Kassenanteil must be an amount between 0 and T (boundaries included)", () => {
  assert.equal(kassenanteilProblem(0, 17680), null)
  assert.equal(kassenanteilProblem(17680, 17680), null)
  assert.match(euro(kassenanteilProblem(17681, 17680) ?? ""), /zwischen 0,00 € und 176,80 €/)
  assert.match(kassenanteilProblem(-1, 17680) ?? "", /zwischen/)
  assert.match(kassenanteilProblem(null, 17680) ?? "", /als Betrag/)
})

test("existing invoice and PDF title name number and date, or say there is none", () => {
  assert.equal(existingInvoiceText(block()), `Bestehende Rechnung Nr.${NBSP}4711 vom 03.09.2026`)
  assert.equal(existingInvoiceText(block({ reference_invoice_date: null })), `Bestehende Rechnung Nr.${NBSP}4711`)
  assert.equal(existingInvoiceText(block({ reference_invoice_number: null, reference_invoice_date: null })), "noch keine ausgestellte Rechnung")
  assert.equal(nachberechnungTitle(block(), "August 2026"), `Nachberechnung zu Rechnung Nr.${NBSP}4711 vom 03.09.2026`)
  assert.equal(nachberechnungTitle({ reference_invoice_number: null }, "August 2026"), "Nachberechnung für August 2026")
})

test("service month: the backend's label, else derived; never a crash on odd input", () => {
  assert.equal(serviceMonthText(block()), "August 2026")
  assert.equal(serviceMonthText(block({ service_month_label: undefined })), "August 2026")
  assert.equal(serviceMonthText(block({ service_month_label: undefined, service_month: "xx" })), "xx")
})

test("badge: with reference number, else the service month; nothing for other rows", () => {
  assert.equal(nachberechnungBadge(view()), `Nachberechnung zu Nr.${NBSP}4711`)
  assert.equal(nachberechnungBadge(view({ reference_invoice_number: null })), "Nachberechnung August 2026")
  assert.equal(nachberechnungBadge(null), null)
  assert.equal(nachberechnungBadge(undefined), null)
})

test("Erledigt lines: draft, numbered, cancelled, closed with reason", () => {
  assert.equal(euro(resolvedText(resolved())), "Nachberechnung als Entwurf · 37,41 €")
  assert.equal(euro(resolvedText(resolved({ invoice_number: 4800 }))), "Nachberechnung Nr. 4800 · 37,41 €")
  assert.equal(euro(resolvedText(resolved({ invoice_number: 4800, billing_status: "storniert" }))), "Nachberechnung Nr. 4800 storniert · 37,41 €")
  assert.equal(
    resolvedText(resolved({ outcome: "closed_without_invoice", reason: "Doppelt übermittelt", amount_cents: 0, nachberechnung: null })),
    "Ohne Rechnung abgeschlossen: Doppelt übermittelt"
  )
})

test("heading counts", () => {
  assert.equal(openHeading(1), "1 nachgereichte Leistung zu entscheiden")
  assert.equal(openHeading(3), "3 nachgereichte Leistungen zu entscheiden")
})

test("confirmations name patient, month and amount", () => {
  const draft = nachberechnungToast(block(), { invoice_number: null, amount_cents: 3741, issue_error: null }, false)
  assert.equal(draft.kind, "success")
  assert.equal(euro(draft.text), "Nachberechnung angelegt: Muster, Hans, Leistungen August 2026, 37,41 €. Sie wird in Schritt 4 ausgestellt.")
  const issued = nachberechnungToast(block(), { invoice_number: 4800, amount_cents: 3741, issue_error: null }, true)
  assert.equal(euro(issued.text), "Nachberechnung Nr. 4800 ausgestellt: Muster, Hans, Leistungen August 2026, 37,41 €.")
  const failed = nachberechnungToast(block(), { invoice_number: null, amount_cents: 3741, issue_error: "PDF fehlgeschlagen" }, true)
  assert.equal(failed.kind, "warning")
  assert.match(euro(failed.text), /Muster, Hans, Leistungen August 2026, 37,41 €.*Schritt 4/)
  assert.equal(euro(closedToast(block(), 17680)), "Ohne Rechnung abgeschlossen: Muster, Hans, Leistungen August 2026, 176,80 €.")
})

function apiError(status: number, body: Record<string, unknown> = {}, message = "Text vom Server.") {
  return Object.assign(new Error(message), { status, body })
}

test("409s: resolved elsewhere, changed and not held back reload; same-period points to step 1", () => {
  const closed = lateBlockRefusal(apiError(409, { code: "already_resolved", outcome: "closed_without_invoice" }), "x")
  assert.equal(closed.kind, "reload")
  assert.match(closed.message, /ohne Rechnung abgeschlossen/)
  const nb = lateBlockRefusal(apiError(409, { code: "already_resolved", outcome: "nachberechnung", invoice_number: 4800 }), "x")
  assert.match(nb.message, /Nachberechnung \(Nr\. 4800\)/)
  assert.equal(lateBlockRefusal(apiError(409, { code: "event_changed" }), "x").kind, "reload")
  assert.equal(lateBlockRefusal(apiError(409, { code: "not_held_back" }), "x").kind, "reload")
  const twin = lateBlockRefusal(apiError(409, { code: "same_period_open", conflicting_care_event_id: "ce_2" }), "x")
  assert.equal(twin.kind, "same_period_open")
  assert.match(twin.message, /Schritt 1/)
})

test("422 keeps the server's German text; network errors get the fallback", () => {
  assert.deepEqual(lateBlockRefusal(apiError(422, {}, "Bitte geben Sie einen Grund an."), "fallback"), {
    kind: "input",
    message: "Bitte geben Sie einen Grund an.",
  })
  assert.deepEqual(lateBlockRefusal(new TypeError("Failed to fetch"), "Bitte erneut versuchen."), {
    kind: "other",
    message: "Bitte erneut versuchen.",
  })
})
