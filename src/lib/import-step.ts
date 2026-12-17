// Step 1 "Import" of "Monat abschließen" (spec Feature 1, step 1): the files
// of the month and one row per Pflegekonto, derived from GET /dashboard/summary
// plus what is running on this visit. Pure and without React so `node --test` can load it
// (import-step.test.ts).

import type { DashboardSummary, ImportMode } from "./api"
import { IMPORT_MODES, importedOnEveryFile, monthFailedOpen, monthFiles, type MonthFile } from "./month-files.ts"

/** "Alle importieren" order: Entlastungsleistung last, so RZH Absetzungen are matched right after it. */
export const IMPORT_ORDER: ImportMode[] = IMPORT_MODES

/** glossary-de.md §4: NBSP in "SGB XI", Pflegekonto numbers with the name. */
export const ACCOUNT_LABELS: Record<ImportMode, string> = {
  sgbxi: "SGB\u00a0XI",
  sgbv: "SGB\u00a0V (Pflegekonto 4092)",
  verhinderungspflege: "Verhinderungspflege (Pflegekonto 4050)",
  entleistung: "Entlastungsleistung (Pflegekonto 4064)",
}

/**
 * What happens to an account on this visit; the counts always come from the
 * summary. An error names the files whose run failed, so "Erneut versuchen"
 * runs exactly those again. `retryFailedId`: the error came from a file's
 * "Erneut versuchen" for its failed entries (POST /imports/{id}/retry_failed),
 * so trying again retries that file's failed entries, not the whole account.
 */
export type AccountRun =
  | { status: "queued" }
  | { status: "running" }
  | { status: "error"; message: string; importIds?: string[]; retryFailedId?: string }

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

/** A file with open failed sections of one account: its own failures list and "Erneut versuchen". */
export interface FailureFile {
  importId: string
  displayName: string
  failedOpen: number
  /** Its "Erneut versuchen" failed: the message stands next to that file's button. */
  error: string | null
}

export interface AccountRow {
  mode: ImportMode
  label: string
  tone: AccountTone
  parts: AccountPart[]
  /** Not run yet on at least one file of the month: "Alle importieren" runs it there. */
  pending: boolean
  /** Open failed sections of the month (a section printed in two files counts once). */
  failedOpen: number
  /** Per file, the open failed sections of this account (oldest file first). */
  failureFiles: FailureFile[]
  error: string | null
}

/** One process_pdf call: an account on a file. */
export interface PendingRun {
  mode: ImportMode
  importId: string
  fileName: string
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
 * added up (a file again with only known entries: "58 übernommen, 58 bereits
 * vorhanden"), so the known ones are told as part of the stored ones.
 */
export function committedText(committed: number, duplicates: number): string {
  const known = Math.min(Math.max(duplicates, 0), committed)
  if (known <= 0) return `${n(committed)} übernommen`
  if (known === committed) return `${n(committed)} übernommen (alle schon vorher vorhanden)`
  return `${n(committed)} übernommen, davon ${n(known)} schon vorher vorhanden`
}

/**
 * Every (account, file) pair that has not run yet, in "Alle importieren"
 * order: account by account (Entlastungsleistung last), oldest file first.
 */
export function pendingRuns(files: MonthFile[], modes: ImportMode[] = IMPORT_ORDER): PendingRun[] {
  const runs: PendingRun[] = []
  for (const mode of IMPORT_ORDER) {
    if (!modes.includes(mode)) continue
    for (const file of files) {
      if (!file.modes[mode]?.imported) runs.push({ mode, importId: file.importId, fileName: file.fileName })
    }
  }
  return runs
}

/** What "Erneut versuchen" on an account row does after an error. */
export type RetryAction =
  | { kind: "retry-failed"; importId: string }
  | { kind: "process"; runs: PendingRun[] }

/**
 * After a failed retry of a file's failed entries: that retry again. After a
 * failed run: the files that failed, else what is still open for the account.
 * `known` also holds a file prepared on this visit that the summary does not list yet.
 */
export function retryAction(
  run: AccountRun | undefined,
  mode: ImportMode,
  files: MonthFile[],
  known: Pick<MonthFile, "importId" | "fileName">[] = files
): RetryAction {
  if (run?.status === "error" && run.retryFailedId) return { kind: "retry-failed", importId: run.retryFailedId }
  const ids = run?.status === "error" ? run.importIds ?? [] : []
  const again = ids.flatMap((id) => {
    const file = known.find((f) => f.importId === id)
    return file ? [{ mode, importId: file.importId, fileName: file.fileName }] : []
  })
  return { kind: "process", runs: again.length > 0 ? again : pendingRuns(files, [mode]) }
}

/** The four accounts of a file (for a file that was just uploaded). */
export function runsForFile(file: Pick<MonthFile, "importId" | "fileName">): PendingRun[] {
  return IMPORT_ORDER.map((mode) => ({ mode, importId: file.importId, fileName: file.fileName }))
}

/**
 * One row per Pflegekonto with the month totals over every file. An account
 * is pending while a file of the month has not run it (a further file,
 * "Weitere Datei hochladen"); what is stored stays visible meanwhile.
 */
export function accountRows(summary: DashboardSummary | undefined, runs: AccountRuns): AccountRow[] {
  const files = monthFiles(summary)
  return IMPORT_ORDER.map((mode) => {
    const counts = summary?.import?.modes[mode]
    const run = runs[mode]
    const pending = files.length === 0 || !importedOnEveryFile(summary, mode)
    const failedOpen = monthFailedOpen(counts)
    // A failed retry of a file's failed entries stays with that file: its list and button stay usable.
    const retryError = run?.status === "error" && run.retryFailedId ? run : null
    const failureFiles = files
      .filter((file) => (file.modes[mode]?.failed_open ?? 0) > 0)
      .map((file) => ({
        importId: file.importId,
        displayName: file.displayName,
        failedOpen: file.modes[mode].failed_open,
        error: retryError?.retryFailedId === file.importId ? retryError.message : null,
      }))
    const base = { mode, label: ACCOUNT_LABELS[mode], pending, failedOpen, failureFiles, error: null }
    const errorShownAtFile = failureFiles.some((file) => file.error !== null)

    if (run?.status === "running") return { ...base, tone: "running", parts: [{ text: "Wird importiert …" }] }
    if (run?.status === "queued") return { ...base, tone: "neutral", parts: [{ text: "Wartet …" }] }
    if (run?.status === "error" && !errorShownAtFile) {
      return { ...base, tone: "danger", parts: [{ text: "Nicht importiert", tone: "danger" }], error: run.message }
    }
    if (!counts?.imported) return { ...base, tone: "neutral", parts: [{ text: "Noch nicht importiert" }] }

    const parts: AccountPart[] = [{ text: committedText(counts.committed, counts.duplicates) }]
    if (failedOpen > 0) {
      parts.push({ text: `${n(failedOpen)} nicht übernommen`, tone: "danger" })
      return { ...base, tone: "danger", parts }
    }
    return { ...base, tone: pending ? "neutral" : "success", parts }
  })
}

/** What a file brought into the month: "173 übernommen". */
export function fileCountText(file: MonthFile): string | null {
  const ran = IMPORT_ORDER.some((mode) => file.modes[mode]?.imported)
  if (!ran) return "Noch nicht importiert"
  if (file.committed === null) return null
  const known = IMPORT_ORDER.reduce((sum, mode) => sum + (file.modes[mode]?.duplicates ?? 0), 0)
  if (file.committed === 0 && known > 0) return `keine neuen Einträge, ${n(known)} schon vorher vorhanden`
  return `${n(file.committed)} übernommen`
}

function monthCommitted(summary: DashboardSummary | undefined): number {
  return IMPORT_ORDER.reduce((sum, mode) => sum + (summary?.import?.modes[mode]?.committed ?? 0), 0)
}

/**
 * Two or more files: "2 Dateien · 173 + 41 übernommen". When a file's count
 * is not known (older imports), only the month total. One file: null.
 */
export function filesLine(summary: DashboardSummary | undefined): string | null {
  const files = monthFiles(summary)
  if (files.length < 2) return null
  const head = `${n(files.length)} Dateien`
  if (files.some((file) => file.committed === null)) return `${head} · ${n(monthCommitted(summary))} übernommen`
  return `${head} · ${files.map((file) => n(file.committed ?? 0)).join(" + ")} übernommen`
}

/** "Importiert am 16.12.2026: 60 übernommen, davon 2 schon vorher vorhanden" (spec step 1, Erledigt). */
export function importResultLine(summary: DashboardSummary | undefined): string | null {
  const imp = summary?.import
  if (!imp?.last_import_at) return null
  const modes = IMPORT_ORDER.map((mode) => imp.modes[mode])
  if (!modes.some((m) => m?.imported)) return null
  const committed = monthCommitted(summary)
  // Per account, never more known entries than stored ones (see committedText).
  const duplicates = modes.reduce((sum, m) => sum + Math.min(m?.duplicates ?? 0, m?.committed ?? 0), 0)
  const failed = modes.reduce((sum, m) => sum + monthFailedOpen(m), 0)
  const parsed = new Date(imp.last_import_at)
  const when = Number.isNaN(parsed.getTime()) ? null : dateFormat.format(parsed)
  let line = `${when ? `Importiert am ${when}: ` : ""}${filesLine(summary) ?? committedText(committed, duplicates)}`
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
    return "Die Abrechnungsdatei passt nicht mehr zum Import. Bitte laden Sie sie über „Weitere Datei hochladen“ erneut hoch."
  }
  if (step === "failures") return "Die nicht übernommenen Einträge konnten nicht geladen werden."
  return GENERIC_ERROR
}

// ---------- "Ohne Übernahme abschließen" ----------

/** One-click reasons in the dialog; staff can also write their own. */
export const CLOSE_FAILURE_REASON_SUGGESTIONS = ["Nichts abzurechnen", "Abschnitt im RZH-PDF fehlerhaft"] as const

/**
 * Why closing a failed entry did not work. `reload`: the list is out of date
 * (another window retried or closed it); the step reloads it and the dialog
 * offers only "Schließen".
 */
export function closeFailureRefusal(error: unknown): { reload: boolean; message: string } {
  const status = typeof error === "object" && error && "status" in error ? Number((error as { status: unknown }).status) : 0
  const body = typeof error === "object" && error && "body" in error ? (error as { body: unknown }).body : null
  const code = body && typeof body === "object" ? (body as Record<string, unknown>).code : undefined
  if (status === 401) return { reload: false, message: "Ihre Sitzung ist abgelaufen. Bitte melden Sie sich erneut an." }
  if (status === 409 || status === 404) {
    const message =
      code === "not_open"
        ? "Dieser Eintrag ist nicht mehr offen, zum Beispiel weil er in einem anderen Fenster übernommen oder abgeschlossen wurde."
        : "Die Einträge wurden inzwischen neu eingelesen."
    return { reload: true, message: `${message} Die Liste wird neu geladen.` }
  }
  if (status === 422) return { reload: false, message: "Bitte geben Sie einen Grund an (mindestens 3 Zeichen)." }
  return { reload: false, message: "Der Eintrag konnte nicht abgeschlossen werden. Bitte versuchen Sie es erneut." }
}

/** Toast after closing: names the entry, never the reason. */
export function closedFailureToast(patientName: string | null | undefined): string {
  return patientName ? `Eintrag von ${patientName} ohne Übernahme abgeschlossen.` : "Eintrag ohne Übernahme abgeschlossen."
}
