// Step 1 "Import" of "Monat abschließen" (spec Feature 1, step 1): one row per
// Pflegekonto, derived from GET /dashboard/summary plus what is running on
// this visit. Pure and without React so `node --test` can load it
// (import-step.test.ts).

import type { DashboardSummary, ImportMode } from "./api"

/** "Alle importieren" order: Entlastungsleistung last, so RZH Absetzungen are matched right after it. */
export const IMPORT_ORDER: ImportMode[] = ["sgbxi", "sgbv", "verhinderungspflege", "entleistung"]

/** glossary-de.md §4: NBSP in "SGB XI", Pflegekonto numbers with the name. */
export const ACCOUNT_LABELS: Record<ImportMode, string> = {
  sgbxi: "SGB\u00a0XI",
  sgbv: "SGB\u00a0V (Pflegekonto 4092)",
  verhinderungspflege: "Verhinderungspflege (Pflegekonto 4050)",
  entleistung: "Entlastungsleistung (Pflegekonto 4064)",
}

/** What happens to an account on this visit; the counts always come from the summary. */
export type AccountRun = { status: "queued" } | { status: "running" } | { status: "error"; message: string }

export type AccountRuns = Partial<Record<ImportMode, AccountRun>>

/**
 * Start a run for `modes`. Other accounts keep their state: an error stays
 * next to its account until that account runs again (spec BR-4), so
 * "Erneut versuchen" on one account does not clear another one's message.
 */
export function queueRuns(previous: AccountRuns, modes: ImportMode[]): AccountRuns {
  const next: AccountRuns = { ...previous }
  for (const mode of modes) next[mode] = { status: "queued" }
  return next
}

export type AccountTone = "neutral" | "running" | "success" | "danger"

export interface AccountPart {
  text: string
  tone?: "danger"
}

export interface AccountRow {
  mode: ImportMode
  label: string
  tone: AccountTone
  parts: AccountPart[]
  /** Not run yet for the current file: "Alle importieren" runs it. */
  pending: boolean
  /** Open failed sections of the newest run (0 while pending). */
  failedOpen: number
  /** Job of the newest run, for the failures list and "Erneut versuchen". */
  importId: string | null
  error: string | null
}

export interface CurrentFile {
  importId: string
  /** Stored name, for process_pdf. */
  fileName: string
  /** Original name, shown to staff. */
  displayName: string
  /** Bytes; only known right after an upload. */
  size: number | null
}

const countFormat = new Intl.NumberFormat("de-DE")
const dateFormat = new Intl.DateTimeFormat("de-DE", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  timeZone: "Europe/Berlin",
})

function n(value: number): string {
  return countFormat.format(value)
}

/**
 * "übernommen" is what is stored for the month over every run; "duplicates"
 * is from the newest run only. Set side by side they would read as if they
 * added up (a second file with only known entries: "58 übernommen, 58 bereits
 * vorhanden"), so the known ones are told as part of the stored ones.
 */
export function committedText(committed: number, duplicates: number): string {
  const known = Math.min(Math.max(duplicates, 0), committed)
  if (known <= 0) return `${n(committed)} übernommen`
  if (known === committed) return `${n(committed)} übernommen (alle schon vorher vorhanden)`
  return `${n(committed)} übernommen, davon ${n(known)} schon vorher vorhanden`
}

/** The month's current file from the summary (after a reload). */
export function currentFileFromSummary(summary: DashboardSummary | undefined): CurrentFile | null {
  const imp = summary?.import
  if (!imp?.import_id || !imp.file_name) return null
  return { importId: imp.import_id, fileName: imp.file_name, displayName: imp.display_name || imp.file_name, size: null }
}

/**
 * One row per Pflegekonto. An account is pending when its newest run belongs
 * to another file (or there is none): after "Andere Datei verwenden" every
 * account runs again on the new file; known sections count as "schon vorher vorhanden".
 */
export function accountRows(
  summary: DashboardSummary | undefined,
  currentImportId: string | null,
  runs: AccountRuns
): AccountRow[] {
  return IMPORT_ORDER.map((mode) => {
    const counts = summary?.import?.modes[mode]
    const run = runs[mode]
    const runImportId = counts?.import_id ?? null
    const pending = !counts?.imported || !runImportId || (currentImportId !== null && runImportId !== currentImportId)
    const failedOpen = pending ? 0 : counts?.failed_open ?? 0
    const base = { mode, label: ACCOUNT_LABELS[mode], pending, failedOpen, importId: pending ? null : runImportId, error: null }

    if (run?.status === "running") return { ...base, tone: "running", parts: [{ text: "Wird importiert …" }] }
    if (run?.status === "queued") return { ...base, tone: "neutral", parts: [{ text: "Wartet …" }] }
    if (run?.status === "error") {
      return { ...base, tone: "danger", parts: [{ text: "Nicht importiert", tone: "danger" }], error: run.message }
    }
    if (pending && counts?.imported && counts.committed > 0 && runImportId) {
      // A newer file was uploaded but not run for this account yet: what is stored stays visible
      // (review PR 8, N2); "Noch nicht importiert" would read as if the month had nothing.
      return {
        ...base,
        tone: "neutral",
        parts: [{ text: `${n(counts.committed)} übernommen` }, { text: "mit der neuen Datei noch nicht importiert" }],
      }
    }
    if (pending || !counts) return { ...base, tone: "neutral", parts: [{ text: "Noch nicht importiert" }] }

    const parts: AccountPart[] = [{ text: committedText(counts.committed, counts.duplicates) }]
    if (failedOpen > 0) {
      parts.push({ text: `${n(failedOpen)} nicht übernommen`, tone: "danger" })
      return { ...base, tone: "danger", parts }
    }
    return { ...base, tone: "success", parts }
  })
}

/** "Importiert am 16.12.2026: 60 übernommen, davon 2 schon vorher vorhanden" (spec step 1, Erledigt). */
export function importResultLine(summary: DashboardSummary | undefined): string | null {
  const imp = summary?.import
  if (!imp?.last_import_at) return null
  const modes = IMPORT_ORDER.map((mode) => imp.modes[mode])
  if (!modes.some((m) => m?.imported)) return null
  const committed = modes.reduce((sum, m) => sum + (m?.committed ?? 0), 0)
  // Per account, never more known entries than stored ones (see committedText).
  const duplicates = modes.reduce((sum, m) => sum + Math.min(m?.duplicates ?? 0, m?.committed ?? 0), 0)
  const failed = modes.reduce((sum, m) => sum + (m?.failed_open ?? 0), 0)
  const parsed = new Date(imp.last_import_at)
  const when = Number.isNaN(parsed.getTime()) ? null : dateFormat.format(parsed)
  let line = `${when ? `Importiert am ${when}: ` : ""}${committedText(committed, duplicates)}`
  if (failed > 0) line += ` · ${n(failed)} nicht übernommen`
  return line
}

const MAX_UPLOAD_BYTES = 50 * 1024 * 1024

/** Checked before the upload; the backend checks the same again. */
export function fileProblem(file: { name: string; size: number }): string | null {
  if (!file.name.toLowerCase().endsWith(".pdf")) return "Bitte wählen Sie eine PDF-Datei."
  if (file.size > MAX_UPLOAD_BYTES) return "Die Datei ist größer als 50 MB. Bitte wählen Sie die Abrechnungsdatei des Rechenzentrums."
  return null
}

const sizeFormat = new Intl.NumberFormat("de-DE", { maximumFractionDigits: 1 })

/** "2,4 MB", "830 KB" */
export function formatFileSize(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${sizeFormat.format(bytes / (1024 * 1024))}\u00a0MB`
  return `${sizeFormat.format(Math.max(1, Math.round(bytes / 1024)))}\u00a0KB`
}

const GENERIC_ERROR =
  "Das hat nicht geklappt. Bitte versuchen Sie es erneut. Wenn es wieder passiert, wenden Sie sich an die Systembetreuung."

/**
 * German text for a failed import call. Backend `detail` texts of these
 * endpoints are partly English, so only the status code is used
 * (glossary-de.md §8: never the raw backend text).
 */
export function importErrorText(error: unknown, step: "upload" | "prepare" | "process" | "failures"): string {
  const status = typeof error === "object" && error && "status" in error ? Number((error as { status: unknown }).status) : 0
  if (status === 401) return "Ihre Sitzung ist abgelaufen. Bitte melden Sie sich erneut an."
  if (step === "upload" && status === 413) return "Die Datei ist größer als 50 MB."
  if (step === "upload" && status === 400) return "Die Datei ist keine gültige PDF-Datei."
  if (step === "prepare" && status === 409) {
    return "Für diesen Monat gibt es Importe aus einer älteren Version, die zuerst bereinigt werden müssen. Bitte wenden Sie sich an die Systembetreuung."
  }
  if (step === "prepare" && status === 404) return "Die hochgeladene Datei wurde nicht gefunden. Bitte laden Sie sie erneut hoch."
  if (step === "process" && (status === 409 || status === 404)) {
    return "Die Abrechnungsdatei passt nicht mehr zum Import. Bitte laden Sie sie über „Andere Datei verwenden“ erneut hoch."
  }
  if (step === "failures") return "Die nicht übernommenen Einträge konnten nicht geladen werden."
  return GENERIC_ERROR
}
