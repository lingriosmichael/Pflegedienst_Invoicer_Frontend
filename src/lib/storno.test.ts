// Run with `npm test` (node --test, Node ≥ 22.18 strips the types).
import { test } from "node:test"
import assert from "node:assert/strict"

import type { InvoiceListRow } from "./api"
import {
  REASON_MAX,
  canCreateCorrection,
  correctionIssueState,
  cleanReason,
  existingCorrection,
  isCorrectionDraft,
  isStornoDocument,
  reasonProblem,
  relationCaption,
  stornoAction,
  stornoBlockText,
  stornoRefusal,
} from "./storno.ts"

// Invented rows (no real patient data).
function row(patch: Partial<InvoiceListRow> = {}): InvoiceListRow {
  return {
    billing_detail_id: "bd_1",
    invoice_number: 4711,
    patient_id: "pat_1",
    patient_name: "Muster, Hans",
    art: "sgbxi",
    list_month: "112026",
    invoicing_month: "112026",
    period_start: "2026-11-01",
    period_end: "2026-11-30",
    amount_cents: 31240,
    service_packet_cents: 4000,
    status: "sent",
    issued_at: "2026-12-02T10:00:00+01:00",
    sent_at: "2026-12-03T10:00:00+01:00",
    paid_at: null,
    pdf_state: "current",
    pdf_available: true,
    locked: true,
    document_type: "invoice",
    storno_allowed: true,
    storno_block: null,
    storno: null,
    storno_of: null,
    correction_of: null,
    correction_billing_detail_id: null,
    related_invoice_number: null,
    ...patch,
  }
}

const cancelled = row({
  status: "cancelled",
  storno_allowed: false,
  storno_block: "already_cancelled",
  storno: { storno_id: "sto_0123456789ab", invoice_number: 4791, storno_date: "2026-12-17T09:00:00+01:00" },
  related_invoice_number: 4791,
})
const stornoRow = row({
  billing_detail_id: "sto_0123456789ab",
  document_type: "storno",
  status: "storno",
  invoice_number: 4791,
  amount_cents: -31240,
  storno_allowed: false,
  storno_block: "storno_document",
  storno_of: { billing_detail_id: "bd_1", invoice_number: 4711, issued_at: "2026-12-02T10:00:00+01:00" },
  related_invoice_number: 4711,
})
const correctionDraft = row({
  billing_detail_id: "bd_2",
  invoice_number: null,
  status: "draft",
  locked: false,
  sent_at: null,
  issued_at: null,
  storno_allowed: false,
  storno_block: "draft",
  correction_of: "bd_1",
  related_invoice_number: 4711,
})

test("the reason is required: 3 to 500 characters after collapsing spaces", () => {
  assert.equal(cleanReason("  Falscher \n  Leistungszeitraum "), "Falscher Leistungszeitraum")
  assert.match(reasonProblem("") ?? "", /mindestens 3 Zeichen/)
  // "a b" is 3 characters once the spaces are collapsed: allowed.
  assert.equal(reasonProblem("  a   b "), null)
  assert.match(reasonProblem("   ab   ") ?? "", /mindestens/)
  assert.equal(reasonProblem("x".repeat(REASON_MAX)), null)
  assert.match(reasonProblem("x".repeat(REASON_MAX + 1)) ?? "", /höchstens 500/)
  // Spaces the backend collapses do not count toward the limit.
  assert.equal(reasonProblem(`${"x".repeat(250)}${" ".repeat(300)}${"y".repeat(249)}`), null)
})

test("Stornieren: offered when the backend allows it, inactive with a German reason otherwise", () => {
  assert.equal(stornoAction(row()), "allowed")
  assert.equal(stornoAction(row({ status: "paid", storno_allowed: false, storno_block: "paid_not_supported" })), "blocked")
  assert.equal(stornoAction(row({ status: "issued", storno_allowed: false, storno_block: "pdf_not_current" })), "blocked")
  assert.equal(stornoAction(correctionDraft), "blocked")
  assert.equal(stornoAction(cancelled), "blocked")
  // No patient invoice, a Stornorechnung, or a backend without Storno: no button at all.
  assert.equal(stornoAction(row({ status: "covered_insurance", storno_allowed: false, storno_block: "not_an_invoice" })), "hidden")
  assert.equal(stornoAction(stornoRow), "hidden")
  assert.equal(stornoAction(row({ storno_allowed: undefined, storno_block: undefined })), "hidden")

  assert.equal(stornoBlockText("paid_not_supported"), "Bezahlte Rechnungen können in der App noch nicht storniert werden.")
  assert.match(stornoBlockText("pdf_not_current"), /PDF neu erstellen/)
  assert.match(stornoBlockText("draft"), /Entwurf/)
  assert.equal(stornoBlockText("already_cancelled", 4791), "Bereits storniert durch Stornorechnung Nr. 4791.")
  assert.equal(stornoBlockText("already_cancelled"), "Bereits storniert.")
})

test("captions: cancelled, Stornorechnung and korrigierte Rechnung name each other's numbers", () => {
  assert.equal(relationCaption(cancelled), "Storniert durch Nr.\u00a04791")
  // m12: the korrigierte Rechnung is named too, once it has a number.
  assert.equal(relationCaption(cancelled, 4792), "Storniert durch Nr.\u00a04791 · korrigiert durch Nr.\u00a04792")
  assert.equal(relationCaption(stornoRow), "zu Rechnung Nr.\u00a04711")
  assert.equal(relationCaption(correctionDraft), "korrigiert Nr.\u00a04711")
  assert.equal(relationCaption(row()), null)
  assert.equal(isStornoDocument(stornoRow), true)
  assert.equal(isStornoDocument(cancelled), false)
})

test("korrigierte Rechnung: offered once per cancelled invoice; its draft is issued from the list", () => {
  assert.equal(canCreateCorrection(cancelled), true)
  assert.equal(canCreateCorrection({ ...cancelled, correction_billing_detail_id: "bd_2" }), false)
  assert.equal(canCreateCorrection(row()), false)
  assert.equal(canCreateCorrection(stornoRow), false)
  assert.equal(isCorrectionDraft(correctionDraft), true)
  assert.equal(isCorrectionDraft({ ...correctionDraft, status: "issued" }), false)
  assert.equal(isCorrectionDraft(row({ status: "draft", invoice_number: null })), false)
})

function apiError(status: number, message: string, body: Record<string, unknown> | null = null) {
  return Object.assign(new Error(message), { status, body })
}

test("409 refusals: already_cancelled names the Storno number; all of them reload the list", () => {
  const already = stornoRefusal(
    apiError(409, "Rechnung 4711 ist bereits storniert (Stornorechnung 4791).", {
      detail: "…",
      code: "already_cancelled",
      storno_id: "sto_0123456789ab",
      storno_invoice_number: 4791,
    }),
    4711
  )
  assert.deepEqual(already, {
    kind: "already_cancelled",
    message: "Rechnung 4711 ist bereits storniert, durch Stornorechnung Nr. 4791.",
    stornoNumber: 4791,
    reload: true,
  })

  const changed = stornoRefusal(apiError(409, "Die Rechnung wurde inzwischen geändert.", { code: "invoice_changed" }), 4711)
  assert.equal(changed.kind, "invoice_changed")
  assert.equal(changed.reload, true)

  const paid = stornoRefusal(apiError(409, "Rechnung 4711 ist bereits bezahlt. …", { code: "paid_not_supported" }), 4711)
  assert.equal(paid.kind, "paid_not_supported")
  assert.equal(paid.message, "Rechnung 4711 ist bereits bezahlt. …")

  const notCancellable = stornoRefusal(
    apiError(409, "Rechnung 4711 hat kein aktuelles PDF.", { code: "not_cancellable", reason: "pdf_not_current" }),
    4711
  )
  assert.deepEqual([notCancellable.kind, notCancellable.reload], ["not_cancellable", true])
})

test("a refused reason (422) can be fixed and sent again; anything else can be retried", () => {
  const reason = stornoRefusal(apiError(422, "Bitte geben Sie einen Grund für die Stornierung an."), 4711)
  assert.deepEqual(reason, { kind: "reason", message: "Bitte geben Sie einen Grund für die Stornierung an.", reload: false })
  const server = stornoRefusal(apiError(500, "Das hat nicht geklappt."), 4711)
  assert.deepEqual([server.kind, server.reload], ["other", false])
  assert.equal(stornoRefusal(new Error(""), 4711).message, "Die Rechnung konnte nicht storniert werden. Bitte versuchen Sie es erneut.")
})

test("409 correction_exists points to the existing korrigierte Rechnung", () => {
  assert.deepEqual(
    existingCorrection(apiError(409, "…", { code: "correction_exists", billing_detail_id: "bd_2", invoice_number: null })),
    { billingDetailId: "bd_2", invoiceNumber: null }
  )
  assert.deepEqual(
    existingCorrection(apiError(409, "…", { code: "correction_exists", billing_detail_id: "bd_2", invoice_number: 4792 })),
    { billingDetailId: "bd_2", invoiceNumber: 4792 }
  )
  assert.equal(existingCorrection(apiError(409, "…", { code: "not_cancelled" })), null)
  assert.equal(existingCorrection(apiError(500, "…", { code: "correction_exists", billing_detail_id: "bd_2" })), null)
})

test("korrigierte Rechnung: Ausstellen only for a freshly loaded draft without a number", () => {
  const draft = { invoice_number: null }
  const issued = { invoice_number: 4802 }
  // Fresh: fetched after the dialog opened, nothing running.
  const fresh = { isError: false, isFetching: false, isFetchedAfterMount: true }
  // Opening the dialog: the refetch on open is running, the cache may already hold a copy.
  const opening = { isError: false, isFetching: true, isFetchedAfterMount: false }

  assert.deepEqual(correctionIssueState(opening), { kind: "loading" })
  assert.deepEqual(correctionIssueState({ ...opening, isFetching: false, isError: true }), { kind: "error" })
  assert.deepEqual(correctionIssueState({ ...fresh, data: draft }), { kind: "ready" })

  // A cached copy without a number (lines editor, earlier opening) never enables Ausstellen:
  // the korrigierte Rechnung may have been issued in another window since.
  assert.deepEqual(correctionIssueState({ ...opening, data: draft }), { kind: "loading" })
  // Fetch finished but nothing fetched since opening (e.g. a refetch that has not started).
  assert.deepEqual(correctionIssueState({ ...fresh, isFetchedAfterMount: false, data: draft }), { kind: "loading" })
  // A refetch running again (window focus) turns it off until it is in.
  assert.deepEqual(correctionIssueState({ ...fresh, isFetching: true, data: draft }), { kind: "loading" })
  // The refetch failed: the cached draft is not good enough.
  assert.deepEqual(correctionIssueState({ ...fresh, isError: true, data: draft }), { kind: "error" })

  // Issued meanwhile (another window): the fresh read has the number.
  assert.deepEqual(correctionIssueState({ ...fresh, data: issued }), { kind: "issued", invoiceNumber: 4802 })
  // A number in any copy is final, even while refetching or after a failed refetch.
  assert.deepEqual(correctionIssueState({ ...opening, data: issued }), { kind: "issued", invoiceNumber: 4802 })
  assert.deepEqual(correctionIssueState({ ...fresh, isError: true, data: issued }), { kind: "issued", invoiceNumber: 4802 })
})

test("m12: issued korrigierte Rechnungen by the invoice they replace", async () => {
  const { correctionNumbers } = await import("./storno.ts")
  const numbers = correctionNumbers([
    { correction_of: "bd_1", invoice_number: 4792, status: "issued" },
    { correction_of: "bd_2", invoice_number: null, status: "draft" },
    { correction_of: null, invoice_number: 4711, status: "cancelled" },
  ])
  assert.deepEqual([...numbers], [["bd_1", 4792]])
})
