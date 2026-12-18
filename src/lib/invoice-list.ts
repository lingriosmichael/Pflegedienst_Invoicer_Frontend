// "Rechnungen" (spec Feature 2): filters in the URL, labels and the summary
// line. Pure and without React so `node --test` can load it
// (invoice-list.test.ts). Type-only imports from ./api are erased.

import type { InvoiceArt, InvoiceListTotals, InvoiceSkipReason, InvoiceStatusCode, PdfState } from "./api"
import { billingMonthLabel, isBillingMonth, resolveBillingMonth } from "./billing-month.ts"

export const ALL_MONTHS = "alle"

/** Status chips (spec Feature 2, flow 2): German slug in the URL, backend code in the API. */
export const STATUS_CHIPS = [
  { slug: "entwurf", code: "draft", label: "Entwurf" },
  { slug: "ausgestellt", code: "issued", label: "Ausgestellt" },
  { slug: "versendet", code: "sent", label: "Versendet" },
  { slug: "ueberfaellig", code: "overdue", label: "Überfällig" },
  { slug: "bezahlt", code: "paid", label: "Bezahlt" },
  { slug: "fehlgeschlagen", code: "issue_failed", label: "Ausstellung fehlgeschlagen" },
  { slug: "storniert", code: "cancelled", label: "Storniert" },
  { slug: "stornorechnung", code: "storno", label: "Stornorechnung" },
] as const satisfies readonly { slug: string; code: InvoiceStatusCode; label: string }[]

export type StatusSlug = (typeof STATUS_CHIPS)[number]["slug"]

/** Art filter offered on screen (spec: SGB XI / Entlastungsleistung / Leistungspaket). */
export const ART_FILTERS = ["sgbxi", "entlastung", "leistungspaket"] as const satisfies readonly InvoiceArt[]
export type ArtFilter = (typeof ART_FILTERS)[number]

/** Art labels (glossary §4, NBSP in "SGB XI"). The other arts only show with "Nur Rechnungen" off. */
export const ART_LABELS: Record<InvoiceArt, string> = {
  sgbxi: "SGB\u00a0XI",
  entlastung: "Entlastungsleistung",
  leistungspaket: "Leistungspaket",
  sgbv: "SGB\u00a0V",
  verhinderungspflege: "Verhinderungspflege",
  beratungsbesuch: "Beratungsbesuch",
  sonstige: "Sonstige",
}

/** `event_type` for the lines panel (it reads the code names). */
export const EVENT_TYPE_BY_ART: Record<InvoiceArt, string> = {
  sgbxi: "SGBXI",
  entlastung: "Entleistung",
  leistungspaket: "ServicePacket",
  sgbv: "SGBV",
  verhinderungspflege: "Verhinderungspflege",
  beratungsbesuch: "Consultation",
  sonstige: "",
}

/** `billing_details.billing_status` behind a derived status (glossary §5.1). */
export function billingStatusOf(status: InvoiceStatusCode): string {
  switch (status) {
    case "draft":
    case "issued":
    case "issue_failed":
      return "invoice_needed"
    case "sent":
    case "overdue":
      return "sent"
    case "cancelled":
      return "storniert"
    case "no_status":
      return ""
    default:
      return status
  }
}

export interface InvoiceFilters {
  /** `MMYYYY` or {@link ALL_MONTHS}. */
  month: string
  status: StatusSlug | null
  art: ArtFilter | null
  q: string
  patientId: string | null
  /** "Nur Rechnungen" (V10): hides "Von der Kasse gedeckt" and "Keine Rechnung nötig". */
  onlyInvoices: boolean
  page: number
}

interface ParamReader {
  get(name: string): string | null
}

const MAX_QUERY_LENGTH = 100

/** Filters from `/rechnungen?monat=…&status=…&art=…&q=…&patient=…&nur_rechnungen=nein&seite=2`. */
export function parseInvoiceFilters(params: ParamReader, now: Date = new Date()): InvoiceFilters {
  const monat = params.get("monat")
  const status = params.get("status")
  const art = params.get("art")
  const page = Number(params.get("seite"))
  const patient = params.get("patient")?.trim()
  return {
    month: monat === ALL_MONTHS ? ALL_MONTHS : resolveBillingMonth(monat, now),
    status: STATUS_CHIPS.find((chip) => chip.slug === status)?.slug ?? null,
    art: (ART_FILTERS as readonly string[]).includes(art ?? "") ? (art as ArtFilter) : null,
    q: (params.get("q") ?? "").slice(0, MAX_QUERY_LENGTH),
    patientId: patient ? patient : null,
    onlyInvoices: params.get("nur_rechnungen") !== "nein",
    page: Number.isInteger(page) && page > 1 ? page : 1,
  }
}

/** The page URL for `filters`. The month is always written, so a copied link shows the same list. */
export function invoiceListHref(filters: InvoiceFilters): string {
  const params = new URLSearchParams()
  params.set("monat", filters.month)
  if (filters.status) params.set("status", filters.status)
  if (filters.art) params.set("art", filters.art)
  if (filters.q.trim()) params.set("q", filters.q.trim())
  if (filters.patientId) params.set("patient", filters.patientId)
  if (!filters.onlyInvoices) params.set("nur_rechnungen", "nein")
  if (filters.page > 1) params.set("seite", String(filters.page))
  return `/rechnungen?${params.toString()}`
}

/** `/rechnungen?monat=112026`, or the patient's invoices across all months. */
export function invoicesHref(options: { month?: string | null; patientId?: string | number | null } = {}): string {
  const params = new URLSearchParams()
  const month = options.month === ALL_MONTHS || isBillingMonth(options.month) ? options.month : null
  if (options.patientId !== null && options.patientId !== undefined && options.patientId !== "") {
    params.set("monat", month ?? ALL_MONTHS)
    params.set("patient", String(options.patientId))
  } else if (month) {
    params.set("monat", month)
  }
  const query = params.toString()
  return query ? `/rechnungen?${query}` : "/rechnungen"
}

/** Query for `GET /invoices` and `GET /invoices/export.csv` (no page for the CSV). */
export function invoiceApiParams(filters: InvoiceFilters, options: { page?: number | null; pageSize?: number } = {}): URLSearchParams {
  const params = new URLSearchParams()
  params.set("abrechnungsmonat", filters.month)
  // A number search "jumps to that row" (spec flow 2): status and Art chips must not hide it.
  const numberSearch = isNumberSearch(filters.q)
  const status = numberSearch ? undefined : STATUS_CHIPS.find((chip) => chip.slug === filters.status)
  if (status) params.set("status", status.code)
  if (filters.art && !numberSearch) params.set("art", filters.art)
  if (filters.q.trim()) params.set("q", filters.q.trim())
  if (filters.patientId) params.set("patient_id", filters.patientId)
  params.set("nur_rechnungen", filters.onlyInvoices ? "true" : "false")
  const page = options.page === undefined ? filters.page : options.page
  if (page !== null) params.set("page", String(page))
  if (options.pageSize) params.set("page_size", String(options.pageSize))
  return params
}

/** A search of digits only is a number search across all months (backend rule). */
export function isNumberSearch(q: string): boolean {
  const compact = q.replace(/\s+/g, "")
  return /^\d{1,12}$/.test(compact)
}

/** Any filter beyond the month: decides between the two empty states. */
export function hasActiveFilter(filters: InvoiceFilters): boolean {
  return !!(filters.status || filters.art || filters.q.trim() || filters.patientId || !filters.onlyInvoices)
}

// ---------- counts and words ----------

const countFormat = new Intl.NumberFormat("de-DE")
const euroFormat = new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR" })

export function plural(n: number, one: string, other: string): string {
  return `${countFormat.format(n)} ${n === 1 ? one : other}`
}

export function formatCents(cents: number): string {
  return euroFormat.format(cents / 100)
}

export function monthScopeLabel(month: string): string {
  return month === ALL_MONTHS ? "Alle Monate" : billingMonthLabel(month)
}

/** Count per chip; "Alle" counts every row the other filters leave. */
export function chipCount(totals: InvoiceListTotals | undefined, slug: StatusSlug | null): number | null {
  if (!totals) return null
  if (slug === null) return Object.values(totals.by_status).reduce((sum, entry) => sum + entry.count, 0)
  const chip = STATUS_CHIPS.find((c) => c.slug === slug)
  return chip ? (totals.by_status[chip.code]?.count ?? 0) : 0
}

/**
 * "November 2026 · 54 Rechnungen · 4.812,40 € · 40 ausgestellt · 12 versendet · 2 bezahlt".
 * The breakdown only without a status filter (with one it would repeat the chip). The amount is the
 * backend's net total: a cancelled invoice counts positive, its Stornorechnung negative.
 */
export function summaryLine(options: {
  scope: string
  totals: InvoiceListTotals
  statusFiltered: boolean
}): string {
  const { scope, totals, statusFiltered } = options
  const parts = [scope, plural(totals.count, "Rechnung", "Rechnungen"), formatCents(totals.amount_cents)]
  if (!statusFiltered) {
    const n = (code: InvoiceStatusCode) => totals.by_status[code]?.count ?? 0
    const breakdown: [number, string][] = [
      [n("draft"), n("draft") === 1 ? "Entwurf" : "Entwürfe"],
      [n("issued"), "ausgestellt"],
      // Same split as the chips: "Versendet 2 · Überfällig 1" reads "2 versendet · 1 überfällig".
      [n("sent"), "versendet"],
      [n("overdue"), "überfällig"],
      [n("paid"), "bezahlt"],
      [n("issue_failed"), "Ausstellung fehlgeschlagen"],
      [n("cancelled"), "storniert"],
      [n("storno"), n("storno") === 1 ? "Stornorechnung" : "Stornorechnungen"],
    ]
    for (const [count, word] of breakdown) {
      if (count > 0) parts.push(`${countFormat.format(count)} ${word}`)
    }
  }
  return parts.join(" · ")
}

// ---------- row actions ----------

type RowState = {
  status: InvoiceStatusCode
  invoice_number: number | null
  pdf_state: PdfState
  locked: boolean
}

/**
 * The PDF action a row offers besides downloading it:
 * - `regenerate`: issued, lines changed since the PDF (V6), not locked: "PDF neu erstellen (Nummer … bleibt)".
 * - `retry_issue`: "Ausstellung fehlgeschlagen": "Erneut ausstellen (Nummer bleibt)".
 * - `issue_in_closing`: a draft. Issuing gives it a permanent number, so it only happens in step 4 of
 *   "Monat abschließen", behind its confirmation (spec A4, A10), never with one click from the list.
 */
export function rowPdfAction(row: RowState): "regenerate" | "retry_issue" | "issue_in_closing" | null {
  if (row.invoice_number === null) return row.status === "draft" ? "issue_in_closing" : null
  if (row.locked) return null
  // fe10 N7: the number exists, the PDF failed; creating it again keeps the number.
  if (row.status === "issue_failed") return "retry_issue"
  // money-trust N1: only an issued invoice can get a new PDF; the backend refuses covered rows.
  if (row.status === "issued" && row.pdf_state === "outdated") return "regenerate"
  return null
}

/**
 * The PDF button in the lines panel. Without an invoice number there is none (creating the PDF would
 * issue the invoice); a number that already exists stays when the PDF is created again. Only an invoice
 * the patient pays (`invoice_needed`) gets a PDF: the backend refuses covered rows (money-trust N1).
 */
export function panelPdfAction(invoice: {
  invoice_number: number | null | undefined
  pdf_state: PdfState
  locked: boolean
  billing_status: string
}): "create" | "recreate" | null {
  if (invoice.locked || invoice.invoice_number === null || invoice.invoice_number === undefined) return null
  if (invoice.billing_status !== "invoice_needed") return null
  return invoice.pdf_state === "current" || invoice.pdf_state === "outdated" ? "recreate" : "create"
}

/** "Als bezahlt markieren" (kept from the Rechnungsverwaltung): one sent invoice at a time, overdue included. */
export function canMarkPaid(row: { status: InvoiceStatusCode; invoice_number: number | null }): boolean {
  return (row.status === "sent" || row.status === "overdue") && row.invoice_number !== null
}

/** The confirmation names the invoice and the patient. */
export function markPaidQuestion(row: { invoice_number: number | null; patient_name: string | null }): string {
  // Names come as "Nachname, Vorname", so they go in brackets.
  const patient = row.patient_name ? ` (${row.patient_name})` : ""
  return `Rechnung ${row.invoice_number ?? "–"}${patient} als bezahlt markieren?`
}

// ---------- "Als versendet markieren" ----------

/** Why a row cannot be marked sent, before asking the backend (null: it can). */
export function sendBlocker(row: { status: InvoiceStatusCode; pdf_available: boolean }): InvoiceSkipReason | null {
  switch (row.status) {
    case "issued":
      return row.pdf_available ? null : "pdf_outdated"
    case "draft":
      return "draft"
    case "issue_failed":
      return "pdf_missing"
    case "sent":
    case "overdue":
      return "already_sent"
    case "paid":
      return "already_paid"
    case "cancelled":
      return "cancelled"
    case "storno":
      return "storno_document"
    default:
      return "not_an_invoice"
  }
}

/** German reason for a skipped row (`POST /invoices/status` → `skipped[].reason`). */
export const SKIP_REASON_LABELS: Record<InvoiceSkipReason, string> = {
  already_sent: "bereits versendet",
  already_paid: "bereits bezahlt",
  not_an_invoice: "keine Rechnung",
  draft: "noch nicht ausgestellt",
  pdf_outdated: "PDF zeigt alte Beträge",
  pdf_missing: "PDF fehlt",
  date_before_issue: "Datum vor dem Ausstellungsdatum",
  not_found: "nicht gefunden",
  cancelled: "storniert",
  storno_document: "Stornorechnung",
  changed: "inzwischen geändert",
}

export function skipReasonLabel(reason: string): string {
  return SKIP_REASON_LABELS[reason as InvoiceSkipReason] ?? SKIP_REASON_LABELS.changed
}

/** Who a left-out row is: its number, a draft, or (gone or not an invoice) just "Eintrag" (fe10 N11). */
export function skipRowLabel(skip: { invoice_number: number | null; reason: string }): string {
  if (skip.invoice_number) return `Rechnung ${skip.invoice_number}`
  return skip.reason === "draft" ? "Entwurf" : "Eintrag"
}

/** "2 noch nicht ausgestellt, 1 bereits versendet": counts per reason, most frequent first. */
export function reasonSummary(reasons: string[]): string {
  const counts = new Map<string, number>()
  for (const reason of reasons) {
    const label = skipReasonLabel(reason)
    counts.set(label, (counts.get(label) ?? 0) + 1)
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([label, count]) => `${countFormat.format(count)} ${label}`)
    .join(", ")
}

/**
 * Result message (spec states): "10 Rechnungen als versendet markiert, 2 nicht (bereits bezahlt)."
 */
export function markSentMessage(updated: number, skippedReasons: string[]): string {
  const done = `${plural(updated, "Rechnung", "Rechnungen")} als versendet markiert`
  if (skippedReasons.length === 0) return `${done}.`
  const labels = [...new Set(skippedReasons.map(skipReasonLabel))].join(", ")
  return `${done}, ${countFormat.format(skippedReasons.length)} nicht (${labels}).`
}

/** Today in the browser's time zone as `YYYY-MM-DD` (the date field's value and max). */
export function isoDay(date: Date = new Date()): string {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, "0")
  const d = String(date.getDate()).padStart(2, "0")
  return `${y}-${m}-${d}`
}

// ---------- one line per row (review V1) ----------

const GERMAN_DATE = /^(\d{2})\.(\d{2})\.(\d{4})$/

/** "01.–30.11.2026", "15.10.–14.11.2026" or "15.12.2025–14.01.2026" from TT.MM.JJJJ dates. */
export function compactPeriod(start: string, end: string): string {
  const a = GERMAN_DATE.exec(start)
  const b = GERMAN_DATE.exec(end)
  if (!a || !b) return `${start}–${end}`
  if (start === end) return start
  if (a[3] !== b[3]) return `${start}–${end}`
  if (a[2] !== b[2]) return `${a[1]}.${a[2]}.–${end}`
  return `${a[1]}.–${end}`
}

/**
 * "Stand" (V1): the later of Ausgestellt and Versendet in one column, e.g.
 * { label: "versendet", at: "2026-09-12" }. Null for drafts. Bezahlt keeps its
 * own column (Michael, 17 Dec 2026: the Bezahlt bits stay as they are).
 */
export function rowStand(row: { issued_at: string | null; sent_at: string | null; paid_at?: string | null }): {
  label: "versendet" | "ausgestellt"
  at: string
} | null {
  if (row.sent_at) return { label: "versendet", at: row.sent_at }
  if (row.issued_at) return { label: "ausgestellt", at: row.issued_at }
  return null
}
