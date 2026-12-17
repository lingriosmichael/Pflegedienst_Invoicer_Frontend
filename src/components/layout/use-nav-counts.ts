"use client";

import { defaultBillingMonth } from "@/lib/billing-month";
import { allOpenAbsetzungen } from "@/lib/month-steps";
import { useDashboardSummary } from "@/lib/use-dashboard-summary";

export interface NavCounts {
  rzhOpen: { count: number; overdue: boolean } | null;
}

/**
 * Sidebar count pill (RZH-Abgleich) from GET /dashboard/summary, the same
 * query as the dashboard (dashboard.md §6.5). B1: the pill links to the
 * all-months list, so it counts the open Absetzungen of every month
 * (`allOpenAbsetzungen`), red when any is open for more than 7 days.
 * Null while loading or on error (no pill then).
 */
export function useNavCounts(): NavCounts {
  const { data } = useDashboardSummary(defaultBillingMonth());
  const open = data ? allOpenAbsetzungen(data) : null;
  return {
    rzhOpen: open ? { count: open.count, overdue: open.overdue > 0 } : null,
  };
}
