"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";

import { getDashboardSummaryAPI, type DashboardSummary } from "@/lib/api";
import { DASHBOARD_FIXTURES, type DashboardFixtureKey } from "@/lib/dashboard-fixtures";

const FIVE_MINUTES = 5 * 60_000;

/** Development preview of states A–H without a backend (`?zustand=C`). */
export const FIXTURES_ENABLED = process.env.NEXT_PUBLIC_DASHBOARD_FIXTURES === "1";

export type DashboardPreview = DashboardFixtureKey | "loading" | "error";

export function previewFor(key: string | null): DashboardPreview | null {
  if (!FIXTURES_ENABLED || !key) return null;
  if (key === "loading" || key === "error") return key;
  return key in DASHBOARD_FIXTURES ? (key as DashboardFixtureKey) : null;
}

/**
 * GET /dashboard/summary for one Abrechnungsmonat (dashboard.md §6.5).
 * Shared by the dashboard and the sidebar badges, so both always agree.
 * Refetches when the tab regains focus and the data is older than 5 minutes,
 * and on every visit of the dashboard (`refetchOnMount: "always"` there), so
 * actions on the step pages show up without a manual refresh.
 */
export function useDashboardSummary(month: string, options: { fixture?: DashboardPreview | null; refetchOnMount?: boolean | "always" } = {}) {
  const { fixture = null, refetchOnMount = true } = options;
  return useQuery<DashboardSummary>({
    queryKey: ["dashboard-summary", month, fixture],
    queryFn: async () => {
      if (fixture) {
        if (fixture === "loading") return new Promise<DashboardSummary>(() => {});
        if (fixture === "error") throw new Error("fixture");
        return { ...DASHBOARD_FIXTURES[fixture](), month };
      }
      return getDashboardSummaryAPI(month);
    },
    staleTime: 30_000,
    placeholderData: keepPreviousData,
    refetchOnMount,
    refetchOnWindowFocus: (query) => Date.now() - query.state.dataUpdatedAt > FIVE_MINUTES,
  });
}
