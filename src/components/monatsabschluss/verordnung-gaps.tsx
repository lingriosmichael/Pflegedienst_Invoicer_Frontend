import Link from "next/link";

import type { VerordnungGapSummary } from "@/lib/api";
import { ACCOUNT_LABELS } from "@/lib/import-step";
import { gapLine, gapTitle } from "@/lib/verordnungen";
import { cn } from "@/lib/utils";
import { buttonVariants } from "@/components/ui/button";
import { DecisionActions, DecisionCard } from "@/components/ui/decision-card";
import { StatusBadge } from "@/components/ui/status-badge";

/**
 * Step 1, SGB V (spec BR-8, §9.6, AC 8/9): patients with SGB V care in the
 * month on days without a valid Verordnung, one line each, and a link to the
 * Verordnungen list. A hint only: it never blocks the step or the month.
 */
export function VerordnungGaps({ gaps }: { gaps: VerordnungGapSummary }) {
  const titleId = "verordnung-luecken";
  return (
    <DecisionCard
      titleId={titleId}
      title={gapTitle(gaps.count)}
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
      <ul className="flex flex-col gap-1.5" aria-labelledby={titleId}>
        {gaps.rows.map((gap, index) => {
          const { name, text } = gapLine(gap);
          return (
            <li key={`${gap.patient_id ?? gap.patient_name}-${index}`} className="text-table text-text-primary tabular-nums">
              <span className="font-medium">{name}</span>
              <span className="text-text-secondary"> – {text}</span>
            </li>
          );
        })}
      </ul>
    </DecisionCard>
  );
}
