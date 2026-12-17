// Synthetic GET /dashboard/summary responses for states A–H of
// billing-month-flow.md §4. Counts and cents only: no names, no real values.
// Used by month-steps.test.ts and, when NEXT_PUBLIC_DASHBOARD_FIXTURES=1, by
// the dashboard's `?zustand=` preview in development.

import type { DashboardImportFile, DashboardImportModeSummary, DashboardSummary, ImportMode, RzhFileParseStatus } from "./api"

type Overrides = {
  [K in keyof DashboardSummary]?: DashboardSummary[K] extends object | null | undefined
    ? Partial<NonNullable<DashboardSummary[K]>> | null
    : DashboardSummary[K]
}

const mode = (imported: boolean, committed = 0, failed_open = 0) => ({ imported, committed, duplicates: 0, failed_open })

export const FILE_1 = "a".repeat(64)
export const FILE_2 = "b".repeat(64)

/** One file of the month (`import.files[]`) that ran `modes`. Synthetic names only. */
export function monthFile(
  importId: string,
  displayName: string,
  modes: Record<ImportMode, Pick<DashboardImportModeSummary, "imported" | "duplicates" | "failed_open">>,
  options: { committed?: number | null; rzh?: RzhFileParseStatus | null; uploadedAt?: string } = {}
): DashboardImportFile {
  const uploadedAt = options.uploadedAt ?? "2026-12-12T10:31:00+01:00"
  return {
    import_id: importId,
    file_name: `${importId.slice(0, 12)}_${displayName.replace(/\s+/g, "_")}`,
    display_name: displayName,
    uploaded_at: uploadedAt,
    last_run_at: uploadedAt,
    committed: options.committed === undefined ? 0 : options.committed,
    modes: {
      sgbxi: { imported: modes.sgbxi.imported, duplicates: modes.sgbxi.duplicates, failed_open: modes.sgbxi.failed_open },
      sgbv: { imported: modes.sgbv.imported, duplicates: modes.sgbv.duplicates, failed_open: modes.sgbv.failed_open },
      verhinderungspflege: {
        imported: modes.verhinderungspflege.imported,
        duplicates: modes.verhinderungspflege.duplicates,
        failed_open: modes.verhinderungspflege.failed_open,
      },
      entleistung: { imported: modes.entleistung.imported, duplicates: modes.entleistung.duplicates, failed_open: modes.entleistung.failed_open },
    },
    rzh_parse_status: options.rzh === undefined ? "parsed" : options.rzh,
    rzh_items: 0,
  }
}

const baseModes = () => ({
  sgbxi: mode(true, 58),
  sgbv: mode(true, 12),
  verhinderungspflege: mode(true, 3),
  entleistung: mode(true, 31),
})

/** November 2026, imported, nothing open: the base every state changes. */
export function baseSummary(): DashboardSummary {
  return {
    month: "112026",
    generated_at: "2026-12-16T09:14:03+01:00",
    months_with_import: ["112026", "102026", "092026"],
    unfinished_months: [],
    import: {
      last_import_at: "2026-12-12T10:31:00+01:00",
      import_id: FILE_1,
      file_name: "RZH_11_2026.pdf",
      display_name: "Abrechnung November.pdf",
      modes: baseModes(),
      file_count: 1,
      files: [{ ...monthFile(FILE_1, "Abrechnung November.pdf", baseModes(), { committed: 104 }), file_name: "RZH_11_2026.pdf" }],
    },
    rzh: {
      month: { statement_registered: true, files_needing_review: 0, decision_needed: 0, unmatched: 0, overdue: 0 },
      all: { open: 0, decision_needed: 0, unmatched: 0, overdue: 0 },
    },
    corrections: { sgbxi_unprepared: 0, late_blocks_held_back: 0, drafts: 0 },
    invoices: {
      issued: 58,
      issued_total_cents: 310470,
      last_issued_at: "2026-12-13T11:02:00+01:00",
      issue_failed: 0,
      entlastung_confirmed_ready: 0,
    },
    receivables: { issued_not_sent: 0, sent_unpaid: 12, sent_unpaid_total_cents: 234018, overdue: 4, overdue_after_days: 14 },
    errors: [],
  }
}

function merge(overrides: Overrides): DashboardSummary {
  const base = baseSummary()
  const out: Record<string, unknown> = { ...base }
  for (const [key, value] of Object.entries(overrides)) {
    const current = (base as unknown as Record<string, unknown>)[key]
    out[key] =
      value && typeof value === "object" && !Array.isArray(value) && current && typeof current === "object"
        ? { ...current, ...value }
        : value
  }
  return out as unknown as DashboardSummary
}

const notImported = {
  last_import_at: null,
  import_id: null,
  file_name: null,
  display_name: null,
  modes: { sgbxi: mode(false), sgbv: mode(false), verhinderungspflege: mode(false), entleistung: mode(false) },
  file_count: 0,
  files: [],
}

const partlyFailedModes = () => ({
  sgbxi: mode(true, 56, 2),
  sgbv: mode(true, 12),
  verhinderungspflege: mode(false),
  entleistung: mode(true, 31),
})

/** RZH returned November in two files: 173 + 41 entries, the second one only partly evaluated. */
const twoFileModes = () => ({
  sgbxi: mode(true, 120),
  sgbv: mode(true, 30),
  verhinderungspflege: mode(true, 8),
  entleistung: mode(true, 56),
})

export const DASHBOARD_FIXTURES = {
  /** A: new month, nothing imported. */
  A: () =>
    merge({
      months_with_import: ["102026", "092026"],
      import: notImported,
      rzh: {
        month: { statement_registered: false, files_needing_review: 0, decision_needed: 0, unmatched: 0, overdue: 0 },
        all: { open: 3, decision_needed: 2, unmatched: 1, overdue: 1 },
      },
      corrections: { sgbxi_unprepared: 0, late_blocks_held_back: 0, drafts: 0 },
      invoices: { issued: 0, issued_total_cents: 0, last_issued_at: null, issue_failed: 0, entlastung_confirmed_ready: 2 },
    }),
  /** B: import partly failed. */
  B: () =>
    merge({
      import: {
        ...baseSummary().import!,
        modes: partlyFailedModes(),
        files: [monthFile(FILE_1, "Abrechnung November.pdf", partlyFailedModes(), { committed: 99 })],
      },
      corrections: { sgbxi_unprepared: 0, late_blocks_held_back: 0, drafts: 56 },
      invoices: { issued: 0, issued_total_cents: 0, last_issued_at: null, issue_failed: 0, entlastung_confirmed_ready: 0 },
    }),
  /** C: Absetzungen wait for a decision, two older than 7 days. */
  C: () =>
    merge({
      rzh: {
        month: { statement_registered: true, files_needing_review: 0, decision_needed: 5, unmatched: 1, overdue: 2 },
        all: { open: 7, decision_needed: 6, unmatched: 1, overdue: 2 },
      },
      corrections: { sgbxi_unprepared: 0, late_blocks_held_back: 0, drafts: 54 },
      invoices: { issued: 0, issued_total_cents: 0, last_issued_at: null, issue_failed: 0, entlastung_confirmed_ready: 2 },
      receivables: { issued_not_sent: 3 },
    }),
  /** C2: this month's RZH file is not registered yet. */
  C2: () =>
    merge({
      import: {
        ...baseSummary().import!,
        files: [monthFile(FILE_1, "Abrechnung November.pdf", baseModes(), { committed: 104, rzh: "registered" })],
      },
      rzh: {
        month: { statement_registered: false, files_needing_review: 0, decision_needed: 0, unmatched: 0, overdue: 0 },
        all: { open: 0, decision_needed: 0, unmatched: 0, overdue: 0 },
      },
      corrections: { sgbxi_unprepared: 54, late_blocks_held_back: 0, drafts: 0 },
      invoices: { issued: 0, issued_total_cents: 0, last_issued_at: null, issue_failed: 0, entlastung_confirmed_ready: 0 },
    }),
  /** D: late SGB XI blocks held back. */
  D: () =>
    merge({
      corrections: { sgbxi_unprepared: 0, late_blocks_held_back: 1, drafts: 54 },
      invoices: { issued: 0, issued_total_cents: 0, last_issued_at: null, issue_failed: 0, entlastung_confirmed_ready: 0 },
      unfinished_months: ["102026"],
    }),
  /** E: invoices already issued, with one failed issue. */
  E: () => merge({ invoices: { issue_failed: 2 } }),
  /** F: drafts ready while Absetzungen are open (soft step 2). */
  F: () =>
    merge({
      rzh: {
        month: { statement_registered: true, files_needing_review: 0, decision_needed: 3, unmatched: 0, overdue: 0 },
        all: { open: 3, decision_needed: 3, unmatched: 0, overdue: 0 },
      },
      corrections: { sgbxi_unprepared: 0, late_blocks_held_back: 0, drafts: 54 },
      invoices: { issued: 0, issued_total_cents: 0, last_issued_at: null, issue_failed: 0, entlastung_confirmed_ready: 0 },
    }),
  /** G: nothing to do. */
  G: () => merge({ months_with_import: ["122026", "112026", "102026"] }),
  /** H: one section could not be computed. */
  H: () => merge({ rzh: null, errors: ["rzh"] }),
  /** I: RZH returned the month in two files (173 + 41), the second one only partly evaluated. */
  I: () =>
    merge({
      import: {
        ...baseSummary().import!,
        import_id: FILE_2,
        display_name: "Abrechnung November Teil 2.pdf",
        modes: twoFileModes(),
        file_count: 2,
        files: [
          monthFile(FILE_1, "Abrechnung November Teil 1.pdf", twoFileModes(), { committed: 173 }),
          monthFile(FILE_2, "Abrechnung November Teil 2.pdf", twoFileModes(), {
            committed: 41,
            rzh: "incomplete",
            uploadedAt: "2026-12-14T09:02:00+01:00",
          }),
        ],
      },
      rzh: {
        month: { statement_registered: true, files_needing_review: 1, decision_needed: 0, unmatched: 0, overdue: 0 },
        all: { open: 0, decision_needed: 0, unmatched: 0, overdue: 0 },
      },
    }),
} satisfies Record<string, () => DashboardSummary>

export type DashboardFixtureKey = keyof typeof DASHBOARD_FIXTURES
