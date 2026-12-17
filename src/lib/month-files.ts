// The files of a billing month (GET /dashboard/summary `import.files`).
// RZH sometimes returns one Abrechnungsmonat in two files (two batches); both
// count for the month (Michael, 17 Dec 2026). Pure, shared by step 1
// (import-step.ts) and the month steps (month-steps.ts).

import type {
  DashboardImportFileMode,
  DashboardImportModeSummary,
  DashboardSummary,
  ImportMode,
  RzhFileParseStatus,
} from "./api"

/** m1: the stored name `Name_<uuid>.pdf` without the uuid (same rule as rzh-cases.ts `storedFileDisplayName`). */
function withoutUploadId(fileName: string): string {
  const match = /^(.+)_[0-9a-f]{32}(\.pdf)$/i.exec(fileName.trim())
  return match ? `${match[1]}${match[2]}` : fileName
}

export const IMPORT_MODES: ImportMode[] = ["sgbxi", "sgbv", "verhinderungspflege", "entleistung"]

export interface MonthFile {
  importId: string
  /** Stored name, for process_pdf and /reconciliation/parse. */
  fileName: string
  /** Original name, shown to staff. */
  displayName: string
  uploadedAt: string | null
  /** Sections first stored from this file; null when not known (older imports). */
  committed: number | null
  modes: Record<ImportMode, DashboardImportFileMode>
  /** `undefined`: the backend does not report it per file (before backend PR 13). */
  rzhParseStatus: RzhFileParseStatus | null | undefined
}

/**
 * Every file of the month, oldest upload first. Without `import.files` (a
 * backend before PR 13) the newest job stands in as the one file, with the
 * month totals.
 */
export function monthFiles(summary: DashboardSummary | undefined): MonthFile[] {
  const imp = summary?.import
  if (!imp) return []
  if (imp.files) {
    return imp.files.map((file) => ({
      importId: file.import_id,
      fileName: file.file_name,
      displayName: withoutUploadId(file.display_name || file.file_name),
      uploadedAt: file.uploaded_at,
      committed: file.committed,
      modes: file.modes,
      rzhParseStatus: file.rzh_parse_status,
    }))
  }
  if (!imp.import_id || !imp.file_name) return []
  const modes = Object.fromEntries(
    IMPORT_MODES.map((mode) => {
      const m = imp.modes[mode]
      return [mode, { imported: !!m?.imported, duplicates: m?.duplicates ?? 0, failed_open: m?.failed_open ?? 0 }]
    })
  ) as Record<ImportMode, DashboardImportFileMode>
  return [
    {
      importId: imp.import_id,
      fileName: imp.file_name,
      displayName: withoutUploadId(imp.display_name || imp.file_name),
      uploadedAt: imp.last_import_at,
      committed: IMPORT_MODES.reduce((sum, mode) => sum + (imp.modes[mode]?.committed ?? 0), 0),
      modes,
      rzhParseStatus: undefined,
    },
  ]
}

/**
 * The account ran on every file of the month. A further file that has not
 * run it yet makes it open again; no file at all: not imported.
 */
export function importedOnEveryFile(summary: DashboardSummary | undefined, mode: ImportMode): boolean {
  if (!summary?.import?.modes[mode]?.imported) return false
  return monthFiles(summary).every((file) => !!file.modes[mode]?.imported)
}

/**
 * Open failed sections of an account over every file of the month (a section
 * printed in two files counts once). `failed_open` alone is the newest run of
 * one file; before backend PR 13's `failed_open_month` it was the month count.
 */
export function monthFailedOpen(mode: Partial<DashboardImportModeSummary> | undefined): number {
  return mode?.failed_open_month ?? mode?.failed_open ?? 0
}

/** Entries held back because two files of the month bill the same period differently. */
export function samePeriodConflictCount(summary: DashboardSummary | undefined): number {
  return summary?.import?.same_period_conflict_count ?? summary?.import?.same_period_conflicts?.length ?? 0
}
