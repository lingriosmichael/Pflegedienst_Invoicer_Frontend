// Synthetic GET /dashboard/summary responses for states A–H of
// billing-month-flow.md §4. Counts and cents only: no names, no real values.
// Used by month-steps.test.ts and, when NEXT_PUBLIC_DASHBOARD_FIXTURES=1, by
// the dashboard's `?zustand=` preview in development.

import type { DashboardSummary } from "./api"

type Overrides = {
  [K in keyof DashboardSummary]?: DashboardSummary[K] extends object | null | undefined
    ? Partial<NonNullable<DashboardSummary[K]>> | null
    : DashboardSummary[K]
}

const mode = (imported: boolean, committed = 0, failed_open = 0) => ({ imported, committed, duplicates: 0, failed_open })

/** November 2026, imported, nothing open: the base every state changes. */
export function baseSummary(): DashboardSummary {
  return {
    month: "112026",
    generated_at: "2026-12-16T09:14:03+01:00",
    months_with_import: ["112026", "102026", "092026"],
    unfinished_months: [],
    import: {
      last_import_at: "2026-12-12T10:31:00+01:00",
      file_name: "RZH_11_2026.pdf",
      modes: {
        sgbxi: mode(true, 58),
        sgbv: mode(true, 12),
        verhinderungspflege: mode(true, 3),
        entleistung: mode(true, 31),
      },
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
  file_name: null,
  modes: { sgbxi: mode(false), sgbv: mode(false), verhinderungspflege: mode(false), entleistung: mode(false) },
}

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
        modes: { sgbxi: mode(true, 56, 2), sgbv: mode(true, 12), verhinderungspflege: mode(false), entleistung: mode(true, 31) },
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
} satisfies Record<string, () => DashboardSummary>

export type DashboardFixtureKey = keyof typeof DASHBOARD_FIXTURES
