// "PDFs herunterladen (ZIP)" and "Sammeldruck (PDF)" in "Rechnungen" (spec Feature 2, flow 5; PR step 7).
// Pure and without React so `node --test` can load it (invoice-files.test.ts). Type-only imports from ./api
// are erased.

import type {
  InvoiceFileKind,
  InvoiceFileSkip,
  InvoiceFileSkipReason,
  InvoiceFilesCheck,
  InvoiceFilesFilterBody,
  InvoiceFilesProgress,
} from "./api"
import { invoiceApiParams, plural, type InvoiceFilters } from "./invoice-list.ts"

/** Words per file kind (button, confirmation, progress). */
export const FILE_KIND_WORDS: Record<
  InvoiceFileKind,
  { button: string; confirm: string; file: string; building: string; loading: string; done: string }
> = {
  zip: {
    button: "PDFs herunterladen (ZIP)",
    confirm: "ZIP herunterladen",
    file: "ZIP-Datei",
    building: "ZIP wird erstellt …",
    loading: "ZIP wird geladen …",
    done: "ZIP heruntergeladen",
  },
  pdf: {
    button: "Sammeldruck (PDF)",
    confirm: "Sammel-PDF herunterladen",
    file: "Sammel-PDF",
    building: "Sammel-PDF wird erstellt …",
    loading: "Sammel-PDF wird geladen …",
    done: "Sammel-PDF heruntergeladen",
  },
}

/**
 * The list's filter for `POST /invoices/files/*`. Built from the same query as `GET /invoices`, so the
 * file holds exactly the rows the list shows (a number search drops status and Art there, too).
 */
export function invoiceFilesFilter(filters: InvoiceFilters): InvoiceFilesFilterBody {
  const params = invoiceApiParams(filters, { page: null })
  return {
    abrechnungsmonat: params.get("abrechnungsmonat") ?? filters.month,
    status: params.getAll("status"),
    art: params.get("art"),
    q: params.get("q"),
    patient_id: params.get("patient_id"),
    nur_rechnungen: params.get("nur_rechnungen") !== "false",
  }
}

/** Same texts as the backend (`SKIP_MESSAGES`), for a row that comes without `message`. */
export const FILE_SKIP_MESSAGES: Record<InvoiceFileSkipReason, string> = {
  not_found: "Rechnung nicht gefunden.",
  not_an_invoice: "Keine Rechnung an den Patienten (z. B. von der Kasse übernommen).",
  draft: "Entwurf: noch keine Rechnungsnummer und kein PDF.",
  issue_failed: "Rechnungsnummer vergeben, aber das PDF wurde nicht erstellt.",
  pdf_outdated: "Nach dem Ausstellen geändert: bitte zuerst das PDF neu erstellen.",
  no_stored_path: "Ältere Rechnung: bitte einzeln herunterladen.",
  file_missing: "PDF-Datei nicht gefunden.",
  file_unreadable: "PDF-Datei ist nicht lesbar.",
}

const GENERIC_SKIP = "Kein PDF vorhanden."

export function fileSkipMessage(skip: Pick<InvoiceFileSkip, "reason" | "message">): string {
  if (typeof skip.message === "string" && skip.message.trim()) return skip.message.trim()
  return FILE_SKIP_MESSAGES[skip.reason] ?? GENERIC_SKIP
}

export interface SkipGroup {
  reason: string
  message: string
  count: number
  /** Invoice numbers in this group, ascending (drafts have none). */
  numbers: number[]
  /** Rows without a number (drafts, rows not found). */
  withoutNumber: number
}

/** Skipped rows grouped by reason, largest group first; numbers ascending. */
export function groupSkipped(skipped: InvoiceFileSkip[]): SkipGroup[] {
  const groups = new Map<string, SkipGroup>()
  for (const skip of skipped) {
    const message = fileSkipMessage(skip)
    const key = `${skip.reason}\u0000${message}`
    const group = groups.get(key) ?? { reason: skip.reason, message, count: 0, numbers: [], withoutNumber: 0 }
    group.count += 1
    if (typeof skip.invoice_number === "number") group.numbers.push(skip.invoice_number)
    else group.withoutNumber += 1
    groups.set(key, group)
  }
  for (const group of groups.values()) group.numbers.sort((a, b) => a - b)
  return [...groups.values()].sort((a, b) => b.count - a.count || a.message.localeCompare(b.message, "de"))
}

const countFormat = new Intl.NumberFormat("de-DE")

/**
 * "Nr. 900041, 900045 und 3 weitere". Invoice numbers are plain digits (glossary: never through
 * NumberFormat). Rows without a number are counted at the end ("2 Entwürfe" for drafts).
 */
export function groupNumbers(group: SkipGroup, max = 12): string {
  const parts: string[] = []
  if (group.numbers.length > 0) {
    const shown = group.numbers.slice(0, max).map(String).join(", ")
    const rest = group.numbers.length - Math.min(max, group.numbers.length)
    parts.push(`Nr. ${shown}${rest > 0 ? ` und ${countFormat.format(rest)} weitere` : ""}`)
  }
  if (group.withoutNumber > 0) {
    parts.push(
      group.reason === "draft"
        ? plural(group.withoutNumber, "Entwurf", "Entwürfe")
        : `${countFormat.format(group.withoutNumber)} ohne Rechnungsnummer`
    )
  }
  return parts.join(" · ")
}

/** Dialog title: the question (glossary §8). */
export function checkQuestion(kind: InvoiceFileKind, check: Pick<InvoiceFilesCheck, "included_count">): string {
  if (check.included_count === 0) return "Keine dieser Rechnungen hat ein PDF"
  const n = plural(check.included_count, "Rechnung", "Rechnungen")
  return kind === "zip" ? `${n} als ZIP herunterladen?` : `${n} als Sammeldruck herunterladen?`
}

/** Dialog body: the consequence. */
export function checkDescription(kind: InvoiceFileKind, check: Pick<InvoiceFilesCheck, "included_count">): string {
  if (check.included_count === 0) {
    return "Entwürfe und Rechnungen ohne aktuelles PDF werden nicht heruntergeladen."
  }
  return kind === "zip"
    ? "Jede Rechnung als eigenes PDF in einer ZIP-Datei, nach Rechnungsnummer sortiert."
    : "Alle Rechnungen in einer PDF-Datei zum Ausdrucken, nach Rechnungsnummer sortiert. Sie enthält Rechnungen mehrerer Patienten: bitte nicht verschicken."
}

/** "52 enthalten · 2 übersprungen". */
export function checkCounts(check: Pick<InvoiceFilesCheck, "included_count" | "skipped_count">): string {
  const parts = [`${countFormat.format(check.included_count)} enthalten`]
  if (check.skipped_count > 0) parts.push(`${countFormat.format(check.skipped_count)} übersprungen`)
  return parts.join(" · ")
}

/** Button text while running: "ZIP wird erstellt …", then "ZIP wird geladen … 40 %". */
export function progressLabel(kind: InvoiceFileKind, progress: InvoiceFilesProgress): string {
  const words = FILE_KIND_WORDS[kind]
  if (progress.phase === "building" || progress.percent === null) {
    return progress.phase === "building" ? words.building : words.loading
  }
  return `${words.loading} ${progress.percent}\u00a0%`
}

/**
 * After a download that holds fewer invoices than the check promised: which of the promised ones a
 * second check now skips (named, with the reason), and how many stay unexplained (a PDF that could
 * not be read while building, which a check cannot see).
 */
export function missingAfterDownload(
  promised: InvoiceFilesCheck["included"],
  receivedCount: number,
  recheck: Pick<InvoiceFilesCheck, "skipped"> | null
): { named: InvoiceFileSkip[]; unexplained: number } {
  const shortfall = Math.max(0, promised.length - receivedCount)
  if (shortfall === 0) return { named: [], unexplained: 0 }
  const promisedIds = new Set(promised.map((row) => row.billing_detail_id))
  const named = (recheck?.skipped ?? [])
    .filter((skip) => promisedIds.has(skip.billing_detail_id))
    .map((skip) => ({ ...skip, message: fileSkipMessage(skip) }))
    .slice(0, shortfall)
  return { named, unexplained: shortfall - named.length }
}

/** Result line: "ZIP heruntergeladen: 52 Rechnungen." / "… 50 Rechnungen, 2 fehlen." */
export function downloadMessage(kind: InvoiceFileKind, included: number, missing: number): string {
  const done = `${FILE_KIND_WORDS[kind].done}: ${plural(included, "Rechnung", "Rechnungen")}`
  if (missing === 0) return `${done}.`
  return `${done}, ${countFormat.format(missing)} ${missing === 1 ? "fehlt" : "fehlen"}.`
}
