"use client";

import { useEffect, useSyncExternalStore } from "react";

import { defaultBillingMonth } from "@/lib/billing-month";
import { allOpenAbsetzungen } from "@/lib/month-steps";
import { useDashboardSummary } from "@/lib/use-dashboard-summary";

export interface NavCounts {
  rzhOpen: { count: number; overdue: boolean } | null;
}

type RzhOpen = NonNullable<NavCounts["rzhOpen"]>;

// G11: the last count of this tab, shown while a reloaded page fetches the
// summary again, so the pill does not blink away and back.
const STORAGE_KEY = "pflegedienst_nav_rzh_open";
let lastStored: { raw: string | null; value: RzhOpen | null } = { raw: null, value: null };

function readStored(): RzhOpen | null {
  let raw: string | null = null;
  try {
    raw = sessionStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
  if (raw !== lastStored.raw) {
    let value: RzhOpen | null = null;
    try {
      const parsed = raw ? JSON.parse(raw) : null;
      if (parsed && typeof parsed.count === "number") value = { count: parsed.count, overdue: !!parsed.overdue };
    } catch {
      value = null;
    }
    lastStored = { raw, value };
  }
  return lastStored.value;
}

const noSubscribe = () => () => {};

/**
 * Sidebar count pill (RZH-Abgleich) from GET /dashboard/summary, the same
 * query as the dashboard (dashboard.md §6.5). B1: the pill links to the
 * all-months list, so it counts the open Absetzungen of every month
 * (`allOpenAbsetzungen`), red when any is open for more than 7 days.
 * While loading it keeps the last known count (G11); no pill on error or
 * when the summary has no RZH data.
 */
export function useNavCounts(): NavCounts {
  const { data, isError } = useDashboardSummary(defaultBillingMonth());
  const stored = useSyncExternalStore(noSubscribe, readStored, () => null);
  const open = data ? allOpenAbsetzungen(data) : null;
  const fresh = open ? { count: open.count, overdue: open.overdue > 0 } : null;

  const freshCount = fresh?.count;
  const freshOverdue = fresh?.overdue;
  useEffect(() => {
    if (freshCount === undefined) return;
    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ count: freshCount, overdue: freshOverdue }));
    } catch {
      // Private mode: no memory, the pill just waits for the data.
    }
  }, [freshCount, freshOverdue]);

  // The stored count only bridges the wait: once the summary has arrived without
  // its RZH part (or failed), there is no pill rather than an old number.
  if (isError) return { rzhOpen: null };
  if (data) return { rzhOpen: fresh };
  return { rzhOpen: stored };
}
