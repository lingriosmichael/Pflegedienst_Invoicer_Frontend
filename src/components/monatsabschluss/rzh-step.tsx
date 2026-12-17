"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CircleAlert, CircleCheck, Loader2, RotateCcw } from "lucide-react";

import {
  getReconciliationCasesAPI,
  listEntlastungDraftsAPI,
  listReconciliationItemsAPI,
  parseReconciliationSourceAPI,
  type DashboardSummary,
} from "@/lib/api";
import { billingMonthLabel } from "@/lib/billing-month";
import { plural } from "@/lib/month-issue";
import { openAbsetzungen, rzhFileProblems, rzhFileText } from "@/lib/month-steps";
import { currentIndex, needsItemsForAutoCases, resultLine, stepCases } from "@/lib/rzh-cases";
import { toast } from "@/lib/toast";
import { cn } from "@/lib/utils";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { RzhCaseCard, RzhCaseCardSkeleton } from "@/components/monatsabschluss/rzh-case-card";
import { EntlastungIssueBlock, entlastungDraftsKey } from "@/components/rzh/entlastung-issue-block";

/** What in the summary changes when a file of the month adds or changes Absetzungen (M5). */
function rzhFilesKey(summary: DashboardSummary): string {
  const files = (summary.import?.files ?? []).map((file) => `${file.import_id}:${file.rzh_parse_status ?? ""}:${file.rzh_items}`);
  const open = openAbsetzungen(summary);
  return [summary.import?.file_count ?? 0, ...files, open ? open.count : ""].join("|");
}

/** Query keys the RZH-Abgleich page reads; refreshed after an answer here. */
const RZH_PAGE_KEYS = [["rzh-reconciliation-items"], ["entlastung-drafts"], ["rzh-reconciliation-batches"]];

/**
 * Step 2 "RZH prüfen" (spec rzh-automatic §3): a result line and the month's
 * open Absetzungen, one case at a time, each with a suggested answer. No
 * intro text (Michael, 17 Dec 2026). The app confirms nothing by itself:
 * every answer is a click. Never a blocker for the SGB XI invoices (D5).
 * When no case is left, the month's released Privatanteile are issued here
 * in one click (§3 item 4).
 */
export function RzhStep({
  month,
  summary,
  onActionDone,
}: {
  month: string;
  summary: DashboardSummary;
  /**
   * After an answer or "Erneut auswerten": refresh, and move on when the step became "Erledigt".
   * `advance: false` keeps the step open (invoices to issue are waiting in it).
   */
  onActionDone: (options?: { advance?: boolean }) => Promise<void>;
}) {
  const queryClient = useQueryClient();
  const monthLabel = billingMonthLabel(month);
  const casesQuery = useQuery({
    queryKey: ["rzh-cases", month],
    queryFn: () => getReconciliationCasesAPI(month),
  });
  const data = casesQuery.data;
  // A2/A3 rows only carry ids: the item list gives patient, amount and month.
  const itemsQuery = useQuery({
    queryKey: ["rzh-reconciliation-items"],
    queryFn: () => listReconciliationItemsAPI().then((result) => result.items || []),
    enabled: needsItemsForAutoCases(data),
  });

  // M5: another file of the month (step 1, "Weitere Datei hochladen") brings new Absetzungen.
  // The summary says so (files, their RZH status, the open count); then the cases are read again.
  const filesKey = rzhFilesKey(summary);
  const seenFilesKey = useRef(filesKey);
  const { refetch: refetchCases } = casesQuery;
  useEffect(() => {
    if (seenFilesKey.current === filesKey) return;
    seenFilesKey.current = filesKey;
    for (const key of RZH_PAGE_KEYS) void queryClient.invalidateQueries({ queryKey: key });
    void refetchCases();
  }, [filesKey, queryClient, refetchCases]);

  const [cursor, setCursor] = useState(0);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const focusNext = useRef(false);

  const cases = data ? stepCases(data, itemsQuery.data) : [];
  const index = currentIndex(cursor, cases.length);
  const current = cases[index] ?? null;

  // After an answer: focus the next card's title (spec §3.2), or the done line.
  const doneRef = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (!focusNext.current || casesQuery.isFetching) return;
    focusNext.current = false;
    (titleRef.current ?? doneRef.current)?.focus({ preventScroll: false });
  }, [current?.reconciliation_item_id, casesQuery.isFetching]);

  const afterAnswer = async (options?: { stay?: boolean }) => {
    focusNext.current = true;
    // A case only matched (or still waiting) stays a case: move past it unless it should stay current.
    if (options?.stay === false) setCursor((value) => value + 1);
    for (const key of RZH_PAGE_KEYS) queryClient.invalidateQueries({ queryKey: key });
    await casesQuery.refetch();
    // The last answer may have released Privatanteile: stay here so they can be issued.
    let stay = false;
    try {
      const drafts = await queryClient.fetchQuery({ queryKey: entlastungDraftsKey(month), queryFn: () => listEntlastungDraftsAPI(month), staleTime: 0 });
      stay = drafts.count > 0;
    } catch {
      stay = true; // The issue block shows its load error with "Erneut versuchen".
    }
    await onActionDone(stay ? { advance: false } : undefined);
  };

  // ---------- files that could not be evaluated ("Erneut auswerten", unchanged) ----------
  const problems = summary.rzh && summary.rzh.month.statement_registered !== null ? rzhFileProblems(summary) : [];
  const toEvaluate = problems.filter((p) => p.status !== "incomplete");
  const [evaluating, setEvaluating] = useState(false);
  const [evaluateError, setEvaluateError] = useState(false);
  const evaluate = async () => {
    if (toEvaluate.length === 0) return;
    setEvaluating(true);
    setEvaluateError(false);
    let found = 0;
    let incomplete = false;
    let failed = false;
    for (const problem of toEvaluate) {
      try {
        const result = await parseReconciliationSourceAPI(problem.fileName);
        found += result.parsed_items;
        if (result.status !== "parsed") incomplete = true;
      } catch {
        failed = true;
      }
    }
    if (failed) setEvaluateError(true);
    else {
      toast.success(
        incomplete
          ? "Ausgewertet. Einige Einträge prüfen Sie im RZH-Abgleich."
          : `Ausgewertet: ${plural(found, "Absetzung", "Absetzungen")} gefunden.`
      );
    }
    await casesQuery.refetch();
    await onActionDone();
    setEvaluating(false);
  };

  const reviewHref = `/rzh-abgleich?monat=${month}#pruefen`;

  return (
    <div className="flex flex-col gap-4">
      {problems.length > 0 && (
        <Alert variant="warning">
          <CircleAlert aria-hidden="true" />
          <AlertDescription className="flex flex-col items-start gap-3">
            <ul className="flex flex-col gap-1 text-text-primary">
              {problems.map((problem) => (
                <li key={problem.importId}>{rzhFileText(problem)}</li>
              ))}
            </ul>
            {toEvaluate.length > 0 && (
              <Button variant="outline" className="text-text-primary" onClick={evaluate} disabled={evaluating}>
                {evaluating ? <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> : <RotateCcw strokeWidth={1.75} aria-hidden="true" />}
                Erneut auswerten
              </Button>
            )}
            {evaluateError && (
              <span role="alert">Die Abrechnungsdatei konnte nicht ausgewertet werden. Bitte versuchen Sie es später erneut.</span>
            )}
          </AlertDescription>
        </Alert>
      )}

      {casesQuery.isError && !data ? (
        // One alert, no counts (R10).
        <Alert variant="destructive">
          <CircleAlert aria-hidden="true" />
          <AlertTitle>Der RZH-Stand für {monthLabel} konnte nicht geladen werden.</AlertTitle>
          <AlertDescription>
            <Button variant="outline" className="mt-1 text-text-primary" onClick={() => casesQuery.refetch()} disabled={casesQuery.isFetching}>
              {casesQuery.isFetching && <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden="true" />}
              Erneut versuchen
            </Button>
          </AlertDescription>
        </Alert>
      ) : !data || (needsItemsForAutoCases(data) && itemsQuery.isPending) ? (
        <div className="flex flex-col gap-4" aria-busy="true">
          <span className="sr-only" role="status">RZH-Stand wird geladen …</span>
          <Skeleton className="h-4 w-[28rem] max-w-full" />
          <RzhCaseCardSkeleton />
        </div>
      ) : (
        <>
          <p className="text-body text-text-primary tabular-nums">{resultLine(data, cases.length)}</p>

          {current ? (
            <RzhCaseCard
              // A case that changed (matched, patient created) starts fresh: no open pick list.
              key={`${current.reconciliation_item_id}:${current.case_type}:${current.suggestion.action}`}
              item={current}
              position={index + 1}
              total={cases.length}
              titleRef={titleRef}
              onDecided={(options) => afterAnswer({ stay: options?.stay ?? true })}
              onSkip={() => {
                focusNext.current = true;
                setCursor(index + 1);
              }}
            />
          ) : (
            <p
              ref={doneRef}
              tabIndex={-1}
              className="flex items-center gap-2 text-body text-text-primary outline-none focus-visible:rounded-sm focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
            >
              <CircleCheck className="size-4 text-green" strokeWidth={1.75} aria-hidden="true" />
              {data.counts.absetzungen > 0
                ? `Alle Absetzungen für ${monthLabel} sind entschieden.`
                : `Für ${monthLabel} gibt es keine Absetzungen.`}
            </p>
          )}
          {!current && (
            <section aria-labelledby="entlastung-issue-heading" className="flex flex-col gap-3">
              <h3 id="entlastung-issue-heading" className="text-title font-semibold text-text-primary">
                Rechnungen ausstellen
              </h3>
              <EntlastungIssueBlock month={month} onChanged={() => onActionDone({ advance: false })} />
            </section>
          )}
          {itemsQuery.isError && needsItemsForAutoCases(data) && (
            <p className="text-label text-text-secondary">
              Einige Absetzungen konnten nicht geladen werden. Sie stehen im RZH-Abgleich.
            </p>
          )}

          <Link href={reviewHref} className={cn(buttonVariants({ variant: "outline" }), "w-fit")}>
            RZH-Abgleich öffnen
          </Link>
        </>
      )}
    </div>
  );
}
