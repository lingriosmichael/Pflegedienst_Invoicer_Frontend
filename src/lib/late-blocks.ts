// Held-back late SGB XI blocks (backend PR 16, app/late_sgbxi.py): step 3 "Leistungen korrigieren"
// lists them with "Als Nachberechnung abrechnen" and "Ohne Rechnung abschließen". Pure and without
// React so `node --test` can load it (late-blocks.test.ts). Type-only imports from ./api are erased.

import type { LateBlockConflict, NachberechnungView, ResolvedLateBlock } from "./api"
import { formatBillingMonth, formatPeriod } from "./format.ts"

/** "082026" -> "August 2026"; anything else unchanged, "" for nothing. */
function monthLong(month: string | null | undefined): string {
  return formatBillingMonth(month, "long", "")
}

const euroFormat = new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR" })

export function euro(cents: number): string {
  return euroFormat.format(cents / 100)
}

/** Euros as the API sends them (`sum_total`) to cents, rounded half up like the backend. */
function cents(euros: number | null | undefined): number {
  return Math.round((euros ?? 0) * 100)
}

/** Quick answers for "Ohne Rechnung abschließen" (Michael's list). */
export const CLOSE_REASON_SUGGESTIONS = ["Doppelt übermittelt", "Kein Privatanteil"] as const

/** The figures the dialog works with, in cents. Older backends without the PR 16 fields fall back to `sum_total`. */
export interface LateBlockFigures {
  totalCents: number
  rzhKassenanteilCents: number
  investmentCents: number
}

export function figuresOf(block: LateBlockConflict): LateBlockFigures {
  const totalCents = block.sum_total_cents ?? cents(block.sum_total)
  return {
    totalCents,
    rzhKassenanteilCents: block.rzh_kassenanteil_cents ?? 0,
    // 6 % of T, rounded by the backend; the fallback rounds the same way (half up on cents).
    investmentCents: block.investment_cost_cents ?? Math.round(totalCents * 0.06),
  }
}

/** Privatanteil for a Kassenanteil C: T − C + Investitionskosten (backend `amounts`, exact in cents). */
export function privatanteilCents(figures: LateBlockFigures, kassenanteilCents: number): number {
  return figures.totalCents - kassenanteilCents + figures.investmentCents
}

/** Prefill of the Kassenanteil field: the RZH value, kept inside 0 … T. */
export function prefillKassenanteilCents(figures: LateBlockFigures): number {
  return Math.min(Math.max(figures.rzhKassenanteilCents, 0), figures.totalCents)
}

/** Why the Kassenanteil cannot be sent (German), or null. `null` input: the field holds no amount. */
export function kassenanteilProblem(kassenanteilCents: number | null, totalCents: number): string | null {
  if (kassenanteilCents === null) return "Bitte geben Sie den Kassenanteil als Betrag ein, zum Beispiel 120,50."
  if (kassenanteilCents < 0 || kassenanteilCents > totalCents) {
    return `Der Kassenanteil muss zwischen 0,00 € und ${euro(totalCents)} liegen.`
  }
  return null
}

/** "August 2026": the backend's label, else derived from `service_month`. */
export function serviceMonthText(block: Pick<LateBlockConflict, "service_month" | "service_month_label">): string {
  return block.service_month_label || monthLong(block.service_month)
}

/** "05.08.2026 – 20.08.2026" */
export function periodText(block: { period_start_date: string | null; period_end_date: string | null }): string {
  return formatPeriod(block.period_start_date, block.period_end_date)
}

/** "Rechnung Nr. 4711 vom 03.09.2026" (NBSP keeps "Nr." with the number), without date when unknown. */
function invoiceRef(number: number, date: string | null | undefined): string {
  return `Rechnung Nr.\u00a0${number}${date ? ` vom ${date}` : ""}`
}

/** The issued invoice of the service month, as the list names it. */
export function existingInvoiceText(block: Pick<LateBlockConflict, "reference_invoice_number" | "reference_invoice_date">): string {
  const number = block.reference_invoice_number
  return number ? `Bestehende ${invoiceRef(number, block.reference_invoice_date)}` : "noch keine ausgestellte Rechnung"
}

/** The PDF title of the Nachberechnung (app/late_sgbxi.py `print_fields`). */
export function nachberechnungTitle(
  reference: { reference_invoice_number?: number | null; reference_invoice_date?: string | null },
  serviceMonth: string
): string {
  const number = reference.reference_invoice_number
  return number ? `Nachberechnung zu ${invoiceRef(number, reference.reference_invoice_date)}` : `Nachberechnung für ${serviceMonth}`
}

/** Badge on step 3/4 rows and in "Rechnungen": "Nachberechnung zu Nr. 4711", or "Nachberechnung August 2026". */
export function nachberechnungBadge(view: NachberechnungView | null | undefined): string | null {
  if (!view) return null
  if (view.reference_invoice_number) return `Nachberechnung zu Nr.\u00a0${view.reference_invoice_number}`
  const month = view.service_month_label || monthLong(view.service_month)
  return month ? `Nachberechnung ${month}` : "Nachberechnung"
}

/** Tooltip of the badge: what the PDF says. */
export function nachberechnungHint(view: NachberechnungView): string {
  const month = view.service_month_label || monthLong(view.service_month)
  return `${nachberechnungTitle(view, month)}. Leistungen im ${month}, die die Pflegekasse erst später abgerechnet hat.`
}

/** "Erledigt" line of a resolved block, after patient · Leistungsmonat. */
export function resolvedText(row: ResolvedLateBlock): string {
  if (row.outcome === "closed_without_invoice") {
    return `Ohne Rechnung abgeschlossen: ${row.reason || "ohne Grund"}`
  }
  const amount = euro(row.amount_cents)
  if (row.billing_status === "storniert") return `Nachberechnung Nr.\u00a0${row.invoice_number} storniert · ${amount}`
  if (row.invoice_number) return `Nachberechnung Nr.\u00a0${row.invoice_number} · ${amount}`
  return `Nachberechnung als Entwurf · ${amount}`
}

/** Step 3 heading: "1 nachgereichte Leistung zu entscheiden". */
export function openHeading(count: number): string {
  return count === 1 ? "1 nachgereichte Leistung zu entscheiden" : `${count} nachgereichte Leistungen zu entscheiden`
}

// ---------- confirmation texts (every confirmation names patient, month and amount) ----------

export function nachberechnungToast(
  block: Pick<LateBlockConflict, "patient_name" | "service_month" | "service_month_label">,
  result: { invoice_number: number | null; amount_cents: number; issue_error: string | null },
  issued: boolean
): { kind: "success" | "warning"; text: string } {
  const who = `${block.patient_name}, Leistungen ${serviceMonthText(block)}`
  const amount = euro(result.amount_cents)
  if (issued && result.invoice_number && !result.issue_error) {
    return { kind: "success", text: `Nachberechnung Nr. ${result.invoice_number} ausgestellt: ${who}, ${amount}.` }
  }
  if (issued) {
    return {
      kind: "warning",
      text: `Nachberechnung angelegt (${who}, ${amount}), aber nicht ausgestellt. Sie können sie in Schritt 4 ausstellen.`,
    }
  }
  return { kind: "success", text: `Nachberechnung angelegt: ${who}, ${amount}. Sie wird in Schritt 4 ausgestellt.` }
}

export function closedToast(block: Pick<LateBlockConflict, "patient_name" | "service_month" | "service_month_label">, totalCents: number): string {
  return `Ohne Rechnung abgeschlossen: ${block.patient_name}, Leistungen ${serviceMonthText(block)}, ${euro(totalCents)}.`
}

// ---------- refusals ----------

interface ErrorLike {
  status?: unknown
  message?: unknown
  body?: unknown
}

export type LateBlockRefusal =
  /** The list on screen is outdated (resolved elsewhere, changed, no longer held back): reload, nothing to retry. */
  | { kind: "reload"; message: string }
  /** Another RZH file of the month carries the block differently: decide that in step 1 first. */
  | { kind: "same_period_open"; message: string }
  /** The input was refused (422): fix it and send again. */
  | { kind: "input"; message: string }
  /** Anything else: try again. */
  | { kind: "other"; message: string }

/** Reads a failed nachberechnung/close call (ApiError: `status`, German `message`, `body.code`). */
export function lateBlockRefusal(error: unknown, fallback: string): LateBlockRefusal {
  const status = (error as ErrorLike | null)?.status
  const raw = (error as ErrorLike | null)?.message
  // ApiError messages are already German (error-text.ts); a dropped connection is not.
  const text = typeof status === "number" && typeof raw === "string" ? raw : ""
  const rawBody = (error as ErrorLike | null)?.body
  const body = rawBody && typeof rawBody === "object" ? (rawBody as Record<string, unknown>) : {}
  if (status === 409) {
    switch (body.code) {
      case "already_resolved": {
        const number = typeof body.invoice_number === "number" ? body.invoice_number : null
        const message =
          body.outcome === "closed_without_invoice"
            ? "Diese Leistungen wurden inzwischen ohne Rechnung abgeschlossen, zum Beispiel in einem anderen Fenster."
            : body.outcome === "nachberechnung"
              ? `Für diese Leistungen gibt es inzwischen eine Nachberechnung${number ? ` (Nr. ${number})` : ""}, zum Beispiel aus einem anderen Fenster.`
              : "Diese Leistungen sind inzwischen abgerechnet."
        return { kind: "reload", message: `${message} Die Liste wird neu geladen.` }
      }
      case "not_held_back":
        return { kind: "reload", message: "Diese Leistungen werden nicht mehr zurückgehalten. Die Liste wird neu geladen." }
      case "event_changed":
        return { kind: "reload", message: "Die Leistungen wurden inzwischen geändert. Die Liste wird neu geladen; bitte prüfen Sie die Beträge erneut." }
      case "same_period_open":
        return {
          kind: "same_period_open",
          message:
            "Eine weitere RZH-Datei dieses Monats enthält diese Leistungen anders. Entscheiden Sie zuerst in Schritt 1, welcher Eintrag gilt.",
        }
    }
    return { kind: "reload", message: text || "Diese Leistungen wurden inzwischen geändert. Die Liste wird neu geladen." }
  }
  if (status === 422) return { kind: "input", message: text || fallback }
  if (status === 404) return { kind: "reload", message: "Diese Leistungen gibt es nicht mehr. Die Liste wird neu geladen." }
  return { kind: "other", message: text || fallback }
}
