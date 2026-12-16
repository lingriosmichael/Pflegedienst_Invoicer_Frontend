"use client";

import { defaultBillingMonth } from "@/lib/billing-month";
import { useDashboardSummary } from "@/lib/use-dashboard-summary";

export interface NavCounts {
  rzhOpen: { count: number; overdue: boolean } | null;
  drafts: { count: number } | null;
}

/**
 * Sidebar count pills from GET /dashboard/summary for the default month, the
 * same query as the dashboard (dashboard.md §6.5), so the pill and the
 * dashboard never disagree. Null while loading or on error (no pill then).
 */
export function useNavCounts(): NavCounts {
  const { data } = useDashboardSummary(defaultBillingMonth());
  return {
    rzhOpen: data?.rzh ? { count: data.rzh.all.decision_needed, overdue: data.rzh.all.overdue > 0 } : null,
    drafts: data?.corrections ? { count: data.corrections.drafts } : null,
  };
}
