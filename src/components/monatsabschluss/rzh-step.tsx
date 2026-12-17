"use client";

import { useState } from "react";
import Link from "next/link";
import { CircleAlert, CircleCheck, Loader2, RotateCcw } from "lucide-react";

import { parseReconciliationSourceAPI, type DashboardSummary } from "@/lib/api";
import { plural } from "@/lib/month-issue";
import { rzhFileProblems, rzhFileText } from "@/lib/month-steps";
import { toast } from "@/lib/toast";
import { cn } from "@/lib/utils";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";

/**
 * Step 2 "RZH prüfen" (spec Feature 1, step 2; audit R1): every file of the
 * month was registered and evaluated at the upload (D2). Names the files
 * whose evaluation needs a look, says what waits for a decision and links to
 * the RZH-Abgleich, where staff decide. No intro text (Michael, 17 Dec 2026).
 * Never a blocker (D5): the hint says the SGB XI invoices can go out anyway.
 */
export function RzhStep({
  month,
  summary,
  onActionDone,
}: {
  month: string;
  summary: DashboardSummary;
  /** After "Erneut auswerten": refresh, and move on when the step became "Erledigt". */
  onActionDone: () => Promise<void>;
}) {
  const [evaluating, setEvaluating] = useState(false);
  const [evaluateError, setEvaluateError] = useState(false);

  const rzh = summary.rzh;
  const reviewHref = `/rzh-abgleich?monat=${month}#pruefen`;
  if (!rzh) {
    return (
      <p className="text-body text-text-secondary">
        Der Stand des RZH-Abgleichs ist gerade nicht verfügbar.{" "}
        <Link href={reviewHref} className="font-medium text-primary underline-offset-4 hover:underline">
          RZH-Abgleich öffnen
        </Link>
      </p>
    );
  }

  // Not comparable for this month: the counts of all months, said as such.
  const allMonths = rzh.month.statement_registered === null;
  const counts = allMonths ? rzh.all : rzh.month;
  const problems = allMonths ? [] : rzhFileProblems(summary);
  // "Erneut auswerten" for files that could not be (or were never) evaluated; an incomplete one is checked by hand.
  const toEvaluate = problems.filter((p) => p.status !== "incomplete");
  const waiting = counts.decision_needed;
  const overdue = counts.overdue;
  const later = counts.unmatched;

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
    await onActionDone();
    setEvaluating(false);
  };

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
              <span role="alert">Das Auswerten hat nicht geklappt. Bitte versuchen Sie es später erneut.</span>
            )}
          </AlertDescription>
        </Alert>
      )}

      <ul className="flex flex-col gap-1.5 text-body" aria-label="Stand der Absetzungen">
        {waiting > 0 ? (
          <li className="text-text-primary">
            <span className="font-semibold tabular-nums">
              {plural(waiting, "Absetzung wartet", "Absetzungen warten")} auf Ihre Entscheidung
            </span>
            {overdue > 0 && overdue <= waiting && (
              <span className="text-warning-foreground">, davon {overdue} seit mehr als 7 Tagen</span>
            )}
          </li>
        ) : (
          <li className="flex items-center gap-2 text-text-primary">
            <CircleCheck className="size-4 text-green" strokeWidth={1.75} aria-hidden="true" />
            Keine Absetzung wartet auf Ihre Entscheidung.
          </li>
        )}
        {overdue > waiting && (
          <li className="text-warning-foreground">
            {overdue === 1 ? "1 Absetzung ist" : `${overdue} Absetzungen sind`} seit mehr als 7 Tagen offen.
          </li>
        )}
        {later > 0 && (
          <li className="text-text-secondary">
            {plural(later, "Absetzung wartet", "Absetzungen warten")} auf einen späteren Import.
          </li>
        )}
        {allMonths && <li className="text-label text-text-secondary">Zahlen für alle Monate.</li>}
      </ul>

      {waiting > 0 && (
        <p className="max-w-prose text-label text-text-secondary">
          Absetzungen betreffen nur Entlastungsleistungen. Die SGB-XI-Rechnungen können Sie trotzdem ausstellen.
        </p>
      )}

      <Link
        href={reviewHref}
        className={cn(buttonVariants({ variant: waiting > 0 ? "default" : "outline" }), "w-fit")}
      >
        {waiting > 0 ? "Absetzungen prüfen" : "RZH-Abgleich öffnen"}
      </Link>
    </div>
  );
}
