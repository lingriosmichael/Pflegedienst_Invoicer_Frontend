// Steps 3 and 4 of "Monat abschließen" (spec Feature 1): drafts, totals,
// the issue run and its result rows, the "erledigt" state (D5). Pure; covered
// by month-issue.test.ts (`npm test`).

import type { DashboardSummary, IssueAllResult, NachberechnungView, SgbxiInvoiceCandidate } from "./api"
import { billingMonthLabel } from "./billing-month.ts"

const countFormat = new Intl.NumberFormat("de-DE")
const euroFormat = new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR" })
const dateFormat = new Intl.DateTimeFormat("de-DE", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  timeZone: "Europe/Berlin",
})

/** "1 Rechnung", "54 Rechnungen", "1.204 Rechnungen" (glossary §7). */
export function plural(count: number, one: string, other: string): string {
  return `${countFormat.format(count)} ${count === 1 ? one : other}`
}

export function euroFromCents(cents: number): string {
  return euroFormat.format(cents / 100)
}

function dateOf(iso: string | null | undefined): string | null {
  if (!iso) return null
  const parsed = new Date(iso)
  return Number.isNaN(parsed.getTime()) ? null : dateFormat.format(parsed)
}

// ---------- drafts (step 3) ----------

/** Rechnungsbetrag of a draft in cents: the backend's `amount_cents`, else `patient_pays`. */
export function draftCents(candidate: Pick<SgbxiInvoiceCandidate, "amount_cents" | "patient_pays">): number {
  return candidate.amount_cents ?? Math.round((candidate.patient_pays ?? 0) * 100)
}

export function totalCents(candidates: Pick<SgbxiInvoiceCandidate, "amount_cents" | "patient_pays">[]): number {
  return candidates.reduce((sum, candidate) => sum + draftCents(candidate), 0)
}

/** "54 Rechnungen · 4.812,40 €" (A3). */
export function countAndTotal(count: number, cents: number): string {
  return `${plural(count, "Rechnung", "Rechnungen")} · ${euroFromCents(cents)}`
}

/** "54 Rechnungsentwürfe für November 2026 (davon 3 neu)" (spec step 3, A2). */
export function draftsHeadline(count: number, month: string, created: number | null): string {
  const base = `${plural(count, "Rechnungsentwurf", "Rechnungsentwürfe")} für ${billingMonthLabel(month)}`
  return created && created > 0 ? `${base} (davon ${countFormat.format(created)} neu)` : base
}

/** Drafts still to issue for the first time, and failed issues (number kept, PDF missing). */
export function splitDrafts<T extends Pick<SgbxiInvoiceCandidate, "issue_failed" | "invoice_number">>(
  candidates: T[]
): { fresh: T[]; failed: T[] } {
  const failed = candidates.filter((c) => c.issue_failed ?? !!c.invoice_number)
  const fresh = candidates.filter((c) => !(c.issue_failed ?? !!c.invoice_number))
  return { fresh, failed }
}

/** State D (billing-month-flow.md): what the held-back blocks mean for issuing. */
export function lateBlocksNote(count: number): string {
  return count === 1
    ? "1 nachgereichte Leistung ist nicht enthalten."
    : `${countFormat.format(count)} nachgereichte Leistungen sind nicht enthalten.`
}

// ---------- issuing (step 4) ----------

/** "54 Rechnungen ausstellen"; after a late import "3 weitere Rechnungen ausstellen". */
export function issueButtonLabel(count: number, alreadyIssued: number): string {
  const noun = count === 1 ? "Rechnung" : "Rechnungen"
  const more = alreadyIssued > 0 ? "weitere " : ""
  return `${countFormat.format(count)} ${more}${noun} ausstellen`
}

/** Title of the confirm dialog: the button text as a question (glossary §8). */
export function issueConfirmTitle(count: number, alreadyIssued: number): string {
  return `${issueButtonLabel(count, alreadyIssued)}?`
}

/**
 * What one "issue-all" run renders: the drafts without a number and the failed
 * issues (number kept, PDF missing); the backend's `_sgbxi_candidates` takes
 * both. Summary, button and confirm dialog count this, so the dialog confirms
 * what the run really issues (A4).
 */
export function issueScope<T extends Pick<SgbxiInvoiceCandidate, "issue_failed" | "invoice_number" | "amount_cents" | "patient_pays">>(
  candidates: T[]
): { count: number; cents: number; fresh: number; retried: number } {
  const { fresh, failed } = splitDrafts(candidates)
  return {
    count: fresh.length + failed.length,
    cents: totalCents(fresh) + totalCents(failed),
    fresh: fresh.length,
    retried: failed.length,
  }
}

/** Confirm-dialog line when the run also re-renders failed issues. */
export function issueRetryNote(retried: number): string | null {
  if (retried === 0) return null
  return retried === 1
    ? "Davon wird 1 fehlgeschlagene Rechnung erneut ausgestellt; ihre Rechnungsnummer bleibt erhalten."
    : `Davon werden ${countFormat.format(retried)} fehlgeschlagene Rechnungen erneut ausgestellt; ihre Rechnungsnummern bleiben erhalten.`
}

export type ResultState = "issued" | "failed"

export interface ResultRow {
  billing_detail_id: string
  invoice_number: number | null
  patient_name: string
  amount_cents: number
  state: ResultState
  /** A late SGB XI block billed on its own (backend PR 16): "Nachberechnung zu Nr. …" badge. */
  nachberechnung?: NachberechnungView | null
}

/** Issued and failed rows in one list, by invoice number (rows without a number last). */
export function sortRows(rows: ResultRow[]): ResultRow[] {
  return [...rows].sort((a, b) => {
    if (a.invoice_number == null && b.invoice_number == null) return a.patient_name.localeCompare(b.patient_name, "de")
    if (a.invoice_number == null) return 1
    if (b.invoice_number == null) return -1
    return a.invoice_number - b.invoice_number
  })
}

/** What the result list shows after an issue-all run or a retry. */
export interface IssueRun {
  rows: ResultRow[]
  issued: number
  failed: number
}

/**
 * The result list after a new issue-all run. A run that issued and failed
 * nothing (a second click, or another tab was faster) keeps the earlier run's
 * rows, so the numbers just issued and their PDFs stay on the page (A5).
 */
export function nextRun(previous: IssueRun | null, next: IssueRun): IssueRun {
  return previous && next.issued === 0 && next.failed === 0 ? previous : next
}

/**
 * Runs `work`, refreshes the lists, and only then clears `busy`: the issue
 * button stays off until the drafts on screen show the new state, so it can't
 * be confirmed a second time against the old drafts. A failed refresh shows
 * its own error in the queries and is not thrown here.
 */
export async function runThenRefresh(
  setBusy: (busy: boolean) => void,
  work: () => Promise<void>,
  refresh: () => Promise<unknown>
): Promise<void> {
  setBusy(true)
  try {
    await work()
  } finally {
    try {
      await refresh()
    } catch {
      // The drafts and summary queries show their own error state.
    } finally {
      setBusy(false)
    }
  }
}

/** The rows of one issue-all run. */
export function resultRows(result: Pick<IssueAllResult, "issued" | "failed_rows">): ResultRow[] {
  return sortRows([
    ...(result.issued ?? []).map((row) => ({ ...row, state: "issued" as const })),
    ...(result.failed_rows ?? []).map((row) => ({ ...row, state: "failed" as const })),
  ])
}

/**
 * Issue-all result rows carry no `nachberechnung` (backend PR 16 sets it on draft rows only):
 * take it from the drafts the run started with, so the result list shows the badge.
 */
export function withNachberechnung(
  rows: ResultRow[],
  candidates: Pick<SgbxiInvoiceCandidate, "billing_detail_id" | "nachberechnung">[]
): ResultRow[] {
  const byId = new Map(candidates.filter((c) => c.nachberechnung).map((c) => [c.billing_detail_id, c.nachberechnung]))
  return rows.map((row) => (row.nachberechnung || !byId.has(row.billing_detail_id) ? row : { ...row, nachberechnung: byId.get(row.billing_detail_id) }))
}

/** Failed issues known from the drafts list (after a reload): number kept, PDF missing. */
export function failedRowsFromDrafts(candidates: SgbxiInvoiceCandidate[]): ResultRow[] {
  return sortRows(
    splitDrafts(candidates).failed.map((c) => ({
      billing_detail_id: c.billing_detail_id,
      invoice_number: c.invoice_number,
      patient_name: c.patient_name,
      amount_cents: draftCents(c),
      state: "failed" as const,
      nachberechnung: c.nachberechnung ?? null,
    }))
  )
}

/** After "Erneut ausstellen" for one row. */
export function applyRetry(
  rows: ResultRow[],
  billingDetailId: string,
  outcome: { ok: true; invoiceNumber: number | null } | { ok: false }
): ResultRow[] {
  return rows.map((row) => {
    if (row.billing_detail_id !== billingDetailId) return row
    if (!outcome.ok) return { ...row, state: "failed" }
    return { ...row, state: "issued", invoice_number: outcome.invoiceNumber ?? row.invoice_number }
  })
}

/**
 * Message pattern of glossary §8: "52 Rechnungen ausgestellt, 2 nicht. Sie
 * können die fehlenden erneut ausstellen; die Rechnungsnummern bleiben erhalten."
 */
export function issueMessage(issued: number, failed: number): string {
  if (failed === 0) {
    return issued === 0 ? "Es war keine Rechnung auszustellen." : `${plural(issued, "Rechnung", "Rechnungen")} ausgestellt.`
  }
  const keep = failed === 1
    ? "Sie können sie erneut ausstellen; die Rechnungsnummer bleibt erhalten."
    : "Sie können die fehlenden erneut ausstellen; die Rechnungsnummern bleiben erhalten."
  if (issued === 0) {
    return `${failed === 1 ? "Die Rechnung konnte" : `${plural(failed, "Rechnung", "Rechnungen")} konnten`} nicht ausgestellt werden. ${keep}`
  }
  return `${plural(issued, "Rechnung", "Rechnungen")} ausgestellt, ${countFormat.format(failed)} nicht. ${keep}`
}

// ---------- the month (D5) ----------

/**
 * "Erledigt" (D5): steps 1, 3 and 4 done. Open Absetzungen (step 2) stay a
 * hint, never a blocker.
 */
export function isMonthDone(steps: { key: string; state: string }[]): boolean {
  const done = (key: string) => steps.find((s) => s.key === key)?.state === "done"
  return done("import") && done("corrections") && done("issue")
}

/** "November 2026 ist erledigt." and "54 Rechnungen ausgestellt am 16.12.2026 · 4.812,40 €". */
export function monthDoneLines(summary: Pick<DashboardSummary, "month" | "invoices">): { title: string; detail: string } {
  const title = `${billingMonthLabel(summary.month)} ist erledigt.`
  const inv = summary.invoices
  // Backend PR 14: cancelled invoices are no longer in `issued`; they are named after it.
  const cancelled = inv?.cancelled ?? 0
  const cancelledText = cancelled > 0 ? `${countFormat.format(cancelled)} storniert` : null
  if (!inv || inv.issued === 0) {
    return { title, detail: cancelledText ? `Keine gültige Rechnung · ${cancelledText}` : "Für diesen Monat war keine Rechnung nötig." }
  }
  const when = dateOf(inv.last_issued_at)
  const issued = `${plural(inv.issued, "Rechnung", "Rechnungen")} ausgestellt${when ? ` am ${when}` : ""}`
  return { title, detail: [issued, euroFromCents(inv.issued_total_cents), cancelledText].filter(Boolean).join(" · ") }
}
