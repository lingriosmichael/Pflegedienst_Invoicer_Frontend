"use client";

import { defaultBillingMonth } from "@/lib/billing-month";
import { openAbsetzungen } from "@/lib/month-steps";
import { useDashboardSummary } from "@/lib/use-dashboard-summary";

export interface NavCounts {
  rzhOpen: { count: number; overdue: boolean } | null;
}

/**
 * Sidebar count pill (RZH-Abgleich) from GET /dashboard/summary for the month
 * being closed (last month), the same query as the dashboard (dashboard.md
 * §6.5). M6: the same count as step 2 and the Übersicht (`openAbsetzungen`).
 * Null while loading or on error (no pill then).
 */
export function useNavCounts(): NavCounts {
  const { data } = useDashboardSummary(defaultBillingMonth());
  const open = data ? openAbsetzungen(data) : null;
  return {
    rzhOpen: open ? { count: open.count, overdue: open.overdue > 0 } : null,
  };
}
