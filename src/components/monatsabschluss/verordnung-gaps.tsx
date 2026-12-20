"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";

import { getVerordnungCheckAPI } from "@/lib/api";
import { ACCOUNT_LABELS } from "@/lib/import-step";
import { effectiveGapCount, gapLine, gapTitle } from "@/lib/verordnungen";
import { cn } from "@/lib/utils";
import { Button, buttonVariants } from "@/components/ui/button";
import { DecisionActions, DecisionCard } from "@/components/ui/decision-card";
import { Skeleton } from "@/components/ui/skeleton";
import { StatusBadge } from "@/components/ui/status-badge";

/**
 * GET /verordnungen/check for step 1, only when the summary counts someone.
 * Shared by the card and the collapsed step line (one request), so both hide
 * when the check answers "disabled" or 0.
 */
export function useVerordnungCheck(month: string, summaryCount: number) {
  const query = useQuery({
    // The summary count in the key: a new count (after an import) fetches the rows again.
    queryKey: ["verordnungen", "check", month, summaryCount],
    queryFn: () => getVerordnungCheckAPI(month),
    enabled: summaryCount > 0,
  });
  return { count: effectiveGapCount(summaryCount, query.data), query };
}

/**
 * Step 1, SGB V (spec BR-8, §9.6, §9.12, AC 8/9). The count comes from
 * `summary.verordnung_check` (no names there); the rows with names from
 * GET /verordnungen/check. One line each, and a link to the Verordnungen list.
 * A hint only: it never blocks the step or the month.
 */
export function VerordnungGaps({ month, count }: { month: string; count: number }) {
  const titleId = "verordnung-luecken";
  const {
    count: shownCount,
    query: { data, isPending, error, refetch, isFetching },
  } = useVerordnungCheck(month, count);
  const rows = data?.rows ?? [];
  // The summary was older than the check (or the check was switched off meanwhile): nothing to show.
  if (shownCount === 0) return null;

  return (
    <DecisionCard
      titleId={titleId}
      title={gapTitle(shownCount)}
      facts={ACCOUNT_LABELS.sgbv}
      badge={
        <StatusBadge tone="warning" icon>
          Hinweis
        </StatusBadge>
      }
      actions={
        <DecisionActions>
          <Link href="/verordnungen" data-slot="button" className={cn(buttonVariants({ variant: "outline" }), "text-text-primary no-underline!")}>
            Verordnungen ansehen
          </Link>
        </DecisionActions>
      }
    >
      {error ? (
        <div role="alert" className="flex flex-wrap items-center gap-x-3 gap-y-2 text-table text-text-secondary">
          <span>Die Patienten konnten nicht geladen werden.</span>
          <Button variant="outline" size="sm" className="text-text-primary" onClick={() => refetch()} disabled={isFetching}>
            Erneut versuchen
          </Button>
        </div>
      ) : isPending ? (
        <ul className="flex flex-col gap-2" aria-label="Patienten werden geladen" aria-busy="true">
          {Array.from({ length: Math.min(Math.max(count, 1), 3) }, (_, index) => (
            <li key={index}>
              <Skeleton className="h-4 w-72 max-w-full" />
            </li>
          ))}
        </ul>
      ) : (
        <ul className="flex flex-col gap-1.5" aria-labelledby={titleId}>
          {rows.map((gap, index) => {
            const { name, text } = gapLine(gap);
            return (
              <li key={`${gap.patient_id ?? gap.patient_name}-${index}`} className="text-table text-text-primary tabular-nums">
                <span className="font-medium">{name}</span>
                <span className="text-text-secondary"> – {text}</span>
              </li>
            );
          })}
        </ul>
      )}
    </DecisionCard>
  );
}
