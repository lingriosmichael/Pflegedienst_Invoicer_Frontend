// Storno in "Rechnungen" (backend PR 14, app/storno.py): which row offers what, the reason check,
// the relation captions and the reading of the 409 refusals. Pure and without React so `node --test`
// can load it (storno.test.ts). Type-only imports from ./api are erased.

import type { InvoiceListRow, StornoBlock } from "./api"

/** Same limits as the backend (`REASON_MIN_LENGTH`, `REASON_MAX_LENGTH`), counted after collapsing spaces. */
export const REASON_MIN = 3
export const REASON_MAX = 500

type StornoRow = Pick<
  InvoiceListRow,
  "status" | "invoice_number" | "document_type" | "storno_allowed" | "storno_block" | "storno" | "correction_of" | "correction_billing_detail_id" | "related_invoice_number"
>

/** A Stornorechnung row (its `billing_detail_id` is the `storno_id`). */
export function isStornoDocument(row: Pick<InvoiceListRow, "document_type" | "status">): boolean {
  return row.document_type === "storno" || row.status === "storno"
}

/** The reason as the backend stores it: whitespace collapsed. */
export function cleanReason(text: string): string {
  return text.split(/\s+/).filter(Boolean).join(" ")
}

/** German problem with the reason, or null when it can be sent. */
export function reasonProblem(text: string): string | null {
  const length = cleanReason(text).length
  if (length < REASON_MIN) return `Bitte geben Sie einen Grund an (mindestens ${REASON_MIN} Zeichen).`
  if (length > REASON_MAX) return `Der Grund ist zu lang (höchstens ${REASON_MAX} Zeichen).`
  return null
}

/** Why "Stornieren" is not offered, for the tooltip. */
export function stornoBlockText(block: StornoBlock | null | undefined, stornoNumber?: number | null): string {
  switch (block) {
    case "paid_not_supported":
      return "Bezahlte Rechnungen können in der App noch nicht storniert werden."
    case "pdf_not_current":
      return "Erst das PDF neu erstellen: storniert wird immer die Fassung, die der Patient hat."
    case "draft":
      return "Ein Entwurf hat noch keine Rechnungsnummer und muss nicht storniert werden."
    case "already_cancelled":
      return stornoNumber ? `Bereits storniert durch Stornorechnung Nr. ${stornoNumber}.` : "Bereits storniert."
    case "storno_document":
      return "Eine Stornorechnung kann nicht storniert werden."
    default:
      return "Für diese Zeile gibt es keine Rechnung, die storniert werden kann."
  }
}

/**
 * "Stornieren" in the row menu and the lines panel: `allowed` (button active), `blocked` (shown inactive
 * with {@link stornoBlockText}) or `hidden` (rows that are no patient invoice, and Stornorechnungen).
 */
export function stornoAction(row: StornoRow): "allowed" | "blocked" | "hidden" {
  if (isStornoDocument(row)) return "hidden"
  if (row.storno_allowed) return "allowed"
  if (row.storno_block === undefined) return "hidden" // backend without Storno
  if (row.storno_block === null || row.storno_block === "not_an_invoice") return "hidden"
  return "blocked"
}

/** "Korrigierte Rechnung ausstellen": a cancelled invoice without a correction yet. */
export function canCreateCorrection(row: StornoRow): boolean {
  return row.status === "cancelled" && !isStornoDocument(row) && !row.correction_billing_detail_id
}

/** A korrigierte Rechnung that is still a draft: it is issued from the list (behind a confirmation). */
export function isCorrectionDraft(row: Pick<InvoiceListRow, "correction_of" | "status">): boolean {
  return !!row.correction_of && row.status === "draft"
}

/**
 * m12: issued korrigierte Rechnungen on the page, by the cancelled invoice they replace.
 */
export function correctionNumbers(rows: Pick<InvoiceListRow, "correction_of" | "invoice_number" | "status">[]): Map<string, number> {
  const numbers = new Map<string, number>()
  for (const row of rows) {
    if (row.correction_of && row.invoice_number && row.status !== "draft") numbers.set(row.correction_of, row.invoice_number)
  }
  return numbers
}

/**
 * The caption under a row's status: "Storniert durch Nr. 4791", "zu Rechnung Nr. 4711" or
 * "korrigiert Nr. 4711" (NBSP: the number stays with "Nr." when the caption wraps). Null otherwise.
 */
export function relationCaption(row: StornoRow, correctedBy?: number | null): string | null {
  const related = row.related_invoice_number ?? null
  if (isStornoDocument(row)) return related ? `zu Rechnung Nr.\u00a0${related}` : null
  if (row.status === "cancelled") {
    const number = row.storno?.invoice_number ?? related
    // m12: and the korrigierte Rechnung that replaced it, when its number is known.
    const corrected = correctedBy ? `korrigiert durch Nr.\u00a0${correctedBy}` : null
    return [number ? `Storniert durch Nr.\u00a0${number}` : null, corrected].filter(Boolean).join(" · ") || null
  }
  if (row.correction_of) return related ? `korrigiert Nr.\u00a0${related}` : "korrigierte Rechnung"
  return null
}

// ---------- refusals ----------

interface ErrorLike {
  status?: unknown
  message?: unknown
  body?: unknown
}

function bodyOf(error: unknown): Record<string, unknown> {
  const body = (error as ErrorLike | null)?.body
  return body && typeof body === "object" ? (body as Record<string, unknown>) : {}
}

function numberOf(value: unknown): number | null {
  return typeof value === "number" && Number.isInteger(value) && value > 0 ? value : null
}

function stringOf(value: unknown): string | null {
  return typeof value === "string" && value ? value : null
}

export type StornoRefusal =
  /** Another Storno came first: show its number, reload the list. */
  | { kind: "already_cancelled"; message: string; stornoNumber: number | null; reload: true }
  /** The row changed (another number, or no longer cancellable): reload, nothing to retry. */
  | { kind: "invoice_changed" | "not_cancellable" | "paid_not_supported"; message: string; reload: true }
  /** The reason was refused (422): fix it and send again. */
  | { kind: "reason"; message: string; reload: false }
  /** Anything else: try again. */
  | { kind: "other"; message: string; reload: false }

/** Reads a failed `POST /billing/detail/{id}/storno` (ApiError: `status`, German `message`, `body.code`). */
export function stornoRefusal(error: unknown, invoiceNumber: number | null): StornoRefusal {
  const status = (error as ErrorLike | null)?.status
  const text = typeof (error as ErrorLike | null)?.message === "string" ? ((error as ErrorLike).message as string) : ""
  const body = bodyOf(error)
  const code = stringOf(body.code)
  const label = invoiceNumber ? `Rechnung ${invoiceNumber}` : "Die Rechnung"
  if (status === 409) {
    switch (code) {
      case "already_cancelled": {
        const stornoNumber = numberOf(body.storno_invoice_number)
        return {
          kind: "already_cancelled",
          message: stornoNumber
            ? `${label} ist bereits storniert, durch Stornorechnung Nr. ${stornoNumber}.`
            : `${label} ist bereits storniert.`,
          stornoNumber,
          reload: true,
        }
      }
      case "invoice_changed":
        return { kind: "invoice_changed", message: "Die Rechnung wurde inzwischen geändert. Die Liste wird neu geladen; bitte prüfen Sie sie und stornieren Sie dann erneut.", reload: true }
      case "paid_not_supported":
        return { kind: "paid_not_supported", message: text || `${label} ist bereits bezahlt. Bezahlte Rechnungen können in der App noch nicht storniert werden.`, reload: true }
      case "not_cancellable":
        return { kind: "not_cancellable", message: text || `${label} kann nicht storniert werden.`, reload: true }
    }
  }
  if (status === 422) {
    return { kind: "reason", message: text || `Bitte geben Sie einen Grund an (mindestens ${REASON_MIN} Zeichen).`, reload: false }
  }
  return { kind: "other", message: text || "Die Rechnung konnte nicht storniert werden. Bitte versuchen Sie es erneut.", reload: false }
}

/** 409 `correction_exists`: the korrigierte Rechnung that is already there (a draft has no number). */
export function existingCorrection(error: unknown): { billingDetailId: string; invoiceNumber: number | null } | null {
  if ((error as ErrorLike | null)?.status !== 409) return null
  const body = bodyOf(error)
  if (body.code !== "correction_exists") return null
  const billingDetailId = stringOf(body.billing_detail_id)
  return billingDetailId ? { billingDetailId, invoiceNumber: numberOf(body.invoice_number) } : null
}

// ---------- issuing a korrigierte Rechnung ----------

export type CorrectionIssueState =
  /** The amount is still loading: "Ausstellen" stays off. */
  | { kind: "loading" }
  /** The lines could not be read: no amount to confirm, "Ausstellen" stays off. */
  | { kind: "error" }
  /** The draft already has a number (a stale row, another window): never issue it again. */
  | { kind: "issued"; invoiceNumber: number }
  /** A draft with its amount loaded: "Ausstellen" is offered. */
  | { kind: "ready" }

/**
 * What the "Korrigierte Rechnung ausstellen?" dialog offers, from `GET /billing/detail/{id}/services`.
 * `regenerate-pdf` on a row that already has a number would render it again with a new date, so a set
 * `invoice_number` means "Bereits ausgestellt als Nr. X" and no button.
 *
 * "Ausstellen" needs a fresh read: the lines may sit in the cache from the lines editor or an earlier
 * opening, and a cached copy without a number says nothing about another window that issued it since.
 * So `ready` only once a fetch started after the dialog opened has finished (`isFetchedAfterMount`)
 * and none is running (`isFetching`). A number in any copy, cached or not, already means `issued`.
 */
export function correctionIssueState(lines: {
  data?: { invoice_number: number | null } | undefined
  isError: boolean
  isFetching: boolean
  isFetchedAfterMount: boolean
}): CorrectionIssueState {
  const number = lines.data ? numberOf(lines.data.invoice_number) : null
  if (number) return { kind: "issued", invoiceNumber: number }
  if (lines.isError) return { kind: "error" }
  if (!lines.data || lines.isFetching || !lines.isFetchedAfterMount) return { kind: "loading" }
  return { kind: "ready" }
}
