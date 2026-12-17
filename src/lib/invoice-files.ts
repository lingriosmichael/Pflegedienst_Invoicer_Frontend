// "PDFs herunterladen (ZIP)" and "Sammeldruck (PDF)" in "Rechnungen" (spec Feature 2, flow 5; PR step 7).
// Pure and without React so `node --test` can load it (invoice-files.test.ts). Type-only imports from ./api
// are erased.

import type {
  InvoiceFileKind,
  InvoiceFileSkip,
  InvoiceFileSkipReason,
  InvoiceFilesCheck,
  InvoiceFilesProgress,
} from "./api"
import { plural } from "./invoice-list.ts"

/** Words per file kind (button, confirmation, progress). */
export const FILE_KIND_WORDS: Record<
  InvoiceFileKind,
  { button: string; confirm: string; failed: string; building: string; loading: string; done: string }
> = {
  zip: {
    button: "PDFs herunterladen (ZIP)",
    confirm: "ZIP herunterladen",
    failed: "Die ZIP-Datei konnte nicht erstellt werden.",
    building: "ZIP wird erstellt …",
    loading: "ZIP wird geladen …",
    done: "ZIP heruntergeladen",
  },
  pdf: {
    button: "Sammeldruck (PDF)",
    confirm: "Sammel-PDF herunterladen",
    failed: "Das Sammel-PDF konnte nicht erstellt werden.",
    building: "Sammel-PDF wird erstellt …",
    loading: "Sammel-PDF wird geladen …",
    done: "Sammel-PDF heruntergeladen",
  },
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
    : "Alle Rechnungen in einer PDF-Datei, nach Rechnungsnummer sortiert. Zum Ausdrucken. Die Datei enthält Rechnungen mehrerer Patienten: bitte nicht per E-Mail weitergeben."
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
export function downloadMessage(kind: InvoiceFileKind, included: number | null, missing: number): string {
  // Without the count header the number is unknown: no promise of a full file (fe11 N8).
  if (included === null) return `${FILE_KIND_WORDS[kind].done}.`
  const done = `${FILE_KIND_WORDS[kind].done}: ${plural(included, "Rechnung", "Rechnungen")}`
  if (missing === 0) return `${done}.`
  return `${done}, ${countFormat.format(missing)} ${missing === 1 ? "fehlt" : "fehlen"}.`
}

/**
 * Statuses whose `detail` the backend writes in German for these routes: 409 (no invoice has a PDF),
 * 413 (Sammel-PDF too large), 422 (more than 500) and 429 (two builds already running, backend PR #11:
 * "Es wird gerade schon eine Datei erstellt …"). Anything else (a dropped connection's
 * "Failed to fetch", a 401/503 from the auth middleware) is English or technical: never shown.
 */
const GERMAN_DETAIL_STATUSES = new Set([409, 413, 422, 429])

/** 413 and 422 fail the same way every time: no retry, no "versuchen Sie es erneut". */
const FINAL_STATUSES = new Set([413, 422])

/** Structural check for `InvoiceFilesError` (api.ts can't be loaded under `node --test`). */
function filesErrorStatus(error: unknown): number | null {
  if (!(error instanceof Error) || error.name !== "InvoiceFilesError") return null
  const status = (error as { status?: unknown }).status
  return typeof status === "number" ? status : null
}

function filesErrorSkipped(error: unknown): InvoiceFileSkip[] {
  const skipped = (error as { skipped?: unknown } | null)?.skipped
  return Array.isArray(skipped) ? skipped : []
}

/** The backend's German text for 409/413/422/429, else `fallback`. */
export function filesErrorTitle(error: unknown, fallback: string): string {
  const status = filesErrorStatus(error)
  const message = error instanceof Error ? error.message.trim() : ""
  return status !== null && GERMAN_DETAIL_STATUSES.has(status) && message ? message : fallback
}

export interface FilesFailureView {
  title: string
  /** Under the title; absent for 413/422 (the backend text says what to do). */
  description?: string
  /** 409: the invoices without a PDF, with the reason. */
  skipped: InvoiceFileSkip[]
  /** Offer "Erneut versuchen": only when trying again can help. */
  retry: boolean
}

const RETRY_HINT = "Bitte prüfen Sie die Verbindung und versuchen Sie es erneut."
const NOTHING_SAVED = "Es wurde keine Datei gespeichert."

/** What the page shows after a failed ZIP or Sammel-PDF download. */
export function downloadFailure(kind: InvoiceFileKind, error: unknown): FilesFailureView {
  const status = filesErrorStatus(error)
  const title = filesErrorTitle(error, FILE_KIND_WORDS[kind].failed)
  if (status !== null && FINAL_STATUSES.has(status)) return { title, skipped: [], retry: false }
  // Busy: the backend's sentence already says to try again shortly.
  if (status === 429) return { title, description: NOTHING_SAVED, skipped: [], retry: true }
  if (status === 409) {
    const skipped = filesErrorSkipped(error)
    return {
      title,
      description: skipped.length > 0 ? `${NOTHING_SAVED} Diese Rechnungen haben kein PDF:` : NOTHING_SAVED,
      skipped,
      retry: false,
    }
  }
  return {
    title,
    description: `${NOTHING_SAVED} ${RETRY_HINT} Wenn es wieder passiert, wenden Sie sich an die Systembetreuung.`,
    skipped: [],
    retry: true,
  }
}

/** What the dialog shows when `POST /invoices/files/check` fails. */
export function checkFailure(error: unknown): Omit<FilesFailureView, "skipped"> {
  const status = filesErrorStatus(error)
  const title = filesErrorTitle(error, "Die Rechnungen konnten nicht geprüft werden.")
  if (status === 429) return { title, retry: true }
  if (status !== null && GERMAN_DETAIL_STATUSES.has(status)) return { title, retry: false }
  return { title, description: RETRY_HINT, retry: true }
}

const SENT_STATUSES = new Set(["sent", "overdue", "paid"])

/**
 * m8 (QA 17 Dec 2026): what the file holds besides invoices still to send, so
 * staff don't mail a cancelled or already sent invoice again:
 * "2 storniert · 5 bereits versendet". Null when there is none or the rows are unknown.
 */
export function includedStatusNote(
  check: Pick<InvoiceFilesCheck, "included">,
  rows: { billing_detail_id: string; status: string }[] | undefined
): string | null {
  if (!rows || rows.length === 0) return null
  const status = new Map(rows.map((row) => [row.billing_detail_id, row.status]))
  let cancelled = 0
  let sent = 0
  for (const entry of check.included) {
    const value = status.get(entry.billing_detail_id)
    if (value === "cancelled") cancelled += 1
    else if (value && SENT_STATUSES.has(value)) sent += 1
  }
  const parts: string[] = []
  if (cancelled > 0) parts.push(`${countFormat.format(cancelled)} storniert`)
  if (sent > 0) parts.push(`${countFormat.format(sent)} bereits versendet`)
  return parts.length ? parts.join(" · ") : null
}
