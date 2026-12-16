"use client";

import { useQuery } from "@tanstack/react-query";

import { listReconciliationItemsAPI, type ReconciliationItem } from "@/lib/api";

const CLOSED_APPLY_STATUSES = ["reviewed", "applied", "dismissed"];
const OVERDUE_AFTER_DAYS = 7;

function isOpen(item: ReconciliationItem) {
  return !CLOSED_APPLY_STATUSES.includes(item.apply_status);
}

function isOverdue(item: ReconciliationItem, now: number) {
  if (!item.created_at) return false;
  const created = new Date(item.created_at).getTime();
  return !Number.isNaN(created) && now - created >= OVERDUE_AFTER_DAYS * 86_400_000;
}

/**
 * Absetzungen waiting for a decision, for the "RZH-Abgleich" nav badge.
 * Shares the query key with the RZH-Abgleich page, so the badge updates when
 * that page refreshes. Counts the same items as its "Absetzungen zur Prüfung"
 * list. Returns null while loading or on error (no badge then).
 *
 * TODO(phase 3): read `rzh.all.decision_needed` from GET /dashboard/summary
 * once that endpoint exists (components.md §6).
 */
export function useRzhOpenCount(): { count: number; overdue: boolean } | null {
  const { data, dataUpdatedAt } = useQuery({
    queryKey: ["rzh-reconciliation-items"],
    queryFn: () => listReconciliationItemsAPI().then((result) => result.items || []),
  });
  if (!data) return null;
  const open = data.filter(isOpen);
  return {
    count: open.length,
    overdue: open.some((item) => isOverdue(item, dataUpdatedAt)),
  };
}
