// "Rechnungen ausstellen" for the month's released Entlastung Privatanteile
// (spec rzh-automatic §3 item 4, §4 step 5; backend PR 19). Pure; covered by
// entlastung-issue.test.ts (`npm test`).

import type { EntlastungDraft, EntlastungIssueAllResult, EntlastungIssueRow } from "./api"
import { isBillingMonth } from "./billing-month.ts"
import { euroFromCents, issueButtonLabel, plural } from "./month-issue.ts"

export const DIRECT_PAYMENT = "DIRECT_PAYMENT"

export const EMPTY_TEXT = "Keine freigegebenen Privatanteile zum Ausstellen."

export function loadErrorText(monthLabel: string): string {
  return `Die freigegebenen Privatanteile für ${monthLabel} konnten nicht geladen werden.`
}

export interface DraftBadge {
  label: string
  tone: "neutral" | "accent" | "danger"
}

/** "Ausstellung fehlgeschlagen · Nr. 900032"; without a number (numbering itself failed) no "Nr." */
export function failedLabel(invoiceNumber: number | null | undefined): string {
  return invoiceNumber ? `Ausstellung fehlgeschlagen · Nr. ${invoiceNumber}` : "Ausstellung fehlgeschlagen"
}

/** Badges of a draft row: Direktzahlung, korrigierte Rechnung, failed issue. */
export function draftBadges(draft: Pick<EntlastungDraft, "reason_code" | "correction_of" | "issue_failed" | "invoice_number">): DraftBadge[] {
  const badges: DraftBadge[] = []
  if (draft.reason_code === DIRECT_PAYMENT) badges.push({ label: "Direktzahlung", tone: "neutral" })
  if (draft.correction_of) badges.push({ label: "Korrigierte Rechnung", tone: "accent" })
  if (draft.issue_failed) badges.push({ label: failedLabel(draft.invoice_number), tone: "danger" })
  return badges
}

/** Title and text of the confirm dialog: the button text as a question. */
export function confirmTexts(count: number): { title: string; body: string } {
  return {
    title: `${issueButtonLabel(count, 0)}?`,
    body: count === 1 ? "Sie erhält eine feste Rechnungsnummer." : "Jede erhält eine feste Rechnungsnummer.",
  }
}

// ---------- the result (stays on the page) ----------

export interface EntlastungResultRow {
  billing_detail_id: string
  invoice_number: number | null
  patient_name: string
  leistungsmonat: string | null
  amount_cents: number
  list_month: string | null
  state: "issued" | "failed"
  /** German reason of a failed row (from the backend). */
  reason: string | null
  /** "Erneut ausstellen" was tried and failed again. */
  failedAgain: boolean
}

export interface EntlastungRun {
  rows: EntlastungResultRow[]
  /** Rows of the latest click that were issued elsewhere or are no longer released. */
  skipped: number
}

function toRow(row: EntlastungIssueRow, state: EntlastungResultRow["state"], failedAgain = false): EntlastungResultRow {
  return {
    billing_detail_id: row.billing_detail_id,
    invoice_number: row.invoice_number ?? null,
    patient_name: row.patient_name,
    leistungsmonat: row.leistungsmonat ?? null,
    amount_cents: row.amount_cents,
    list_month: row.list_month ?? null,
    state,
    reason: state === "failed" ? row.reason ?? null : null,
    failedAgain,
  }
}

/** Issued and failed rows by invoice number; rows without a number last, by name. */
function sortRows(rows: EntlastungResultRow[]): EntlastungResultRow[] {
  return [...rows].sort((a, b) => {
    if (a.invoice_number == null && b.invoice_number == null) return a.patient_name.localeCompare(b.patient_name, "de")
    if (a.invoice_number == null) return 1
    if (b.invoice_number == null) return -1
    return a.invoice_number - b.invoice_number
  })
}

/**
 * The result list after a click ("Rechnungen ausstellen" or "Erneut ausstellen").
 * Counts come from the arrays, never from `total_cases` (that counts only the
 * rows still released, not the skipped ones). Rows of earlier clicks stay on the
 * page; a row in the new result replaces its earlier state, a skipped row leaves
 * the list (the drafts are read again).
 */
export function mergeRun(
  previous: EntlastungRun | null,
  result: Pick<EntlastungIssueAllResult, "issued" | "failed_rows" | "skipped_rows">,
  options: { retry?: boolean } = {}
): EntlastungRun {
  const issued = result.issued ?? []
  const failed = result.failed_rows ?? []
  const skipped = result.skipped_rows ?? []
  const touched = new Set([...issued, ...failed, ...skipped].map((row) => row.billing_detail_id))
  const kept = (previous?.rows ?? []).filter((row) => !touched.has(row.billing_detail_id))
  return {
    rows: sortRows([
      ...kept,
      ...issued.map((row) => toRow(row, "issued")),
      ...failed.map((row) => toRow(row, "failed", !!options.retry)),
    ]),
    skipped: skipped.length,
  }
}

/** Failed rows on screen: their drafts are not listed a second time above the button. */
export function openDrafts<T extends Pick<EntlastungDraft, "billing_detail_id">>(candidates: T[], run: EntlastungRun | null): T[] {
  const shown = new Set((run?.rows ?? []).filter((row) => row.state === "failed").map((row) => row.billing_detail_id))
  return candidates.filter((candidate) => !shown.has(candidate.billing_detail_id))
}

/** "3 Rechnungen ausgestellt · 94,50 €" and, if any, "1 Rechnung konnte nicht ausgestellt werden." */
export function runLines(run: EntlastungRun): string[] {
  const issued = run.rows.filter((row) => row.state === "issued")
  const failed = run.rows.length - issued.length
  const lines: string[] = []
  if (issued.length > 0) {
    const cents = issued.reduce((sum, row) => sum + row.amount_cents, 0)
    lines.push(`${plural(issued.length, "Rechnung", "Rechnungen")} ausgestellt · ${euroFromCents(cents)}`)
  }
  if (failed > 0) {
    lines.push(
      failed === 1
        ? "1 Rechnung konnte nicht ausgestellt werden."
        : `${plural(failed, "Rechnung", "Rechnungen")} konnten nicht ausgestellt werden.`
    )
  }
  return lines
}

export function skippedNote(count: number): string | null {
  if (count <= 0) return null
  return count === 1
    ? "1 Rechnung war bereits anderweitig ausgestellt oder ist nicht mehr frei."
    : `${plural(count, "Rechnung", "Rechnungen")} waren bereits anderweitig ausgestellt oder sind nicht mehr frei.`
}

/** "In der Rechnungsliste ansehen": the list month of the issued invoices (D6), else the month worked on. */
export function invoiceListHref(run: EntlastungRun | null, month: string): string {
  const listMonth = run?.rows.find((row) => row.state === "issued" && isBillingMonth(row.list_month))?.list_month
  return `/rechnungen?monat=${listMonth ?? month}`
}
