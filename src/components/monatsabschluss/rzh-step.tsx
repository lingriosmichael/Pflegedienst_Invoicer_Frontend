"use client";

import { useState } from "react";
import Link from "next/link";
import { CircleAlert, CircleCheck, Loader2, RotateCcw } from "lucide-react";

import { parseReconciliationSourceAPI, type DashboardSummary } from "@/lib/api";
import { plural } from "@/lib/month-issue";
import { toast } from "@/lib/toast";
import { cn } from "@/lib/utils";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";

/**
 * Step 2 "RZH prüfen" (spec Feature 1, step 2; audit R1): the Abrechnungsdatei
 * was registered and evaluated at the upload (D2). Says in plain German what
 * waits for a decision and links to the RZH-Abgleich, where staff decide.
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
  const fileName = summary.import?.file_name ?? null;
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
  const notEvaluated = !allMonths && (rzh.month.files_needing_review > 0 || rzh.month.statement_registered === false);
  const waiting = counts.decision_needed;
  const overdue = counts.overdue;
  const later = counts.unmatched;

  const evaluate = async () => {
    if (!fileName) return;
    setEvaluating(true);
    setEvaluateError(false);
    try {
      const result = await parseReconciliationSourceAPI(fileName);
      toast.success(
        result.status === "parsed"
          ? `Abrechnungsdatei ausgewertet: ${plural(result.parsed_items, "Absetzung", "Absetzungen")} gefunden.`
          : "Abrechnungsdatei ausgewertet. Einige Einträge müssen Sie im RZH-Abgleich prüfen."
      );
      await onActionDone();
    } catch {
      setEvaluateError(true);
    } finally {
      setEvaluating(false);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <p className="max-w-prose text-body text-text-secondary">
        Das Rechenzentrum (RZH) zahlt manche Entlastungsleistungen nicht ganz (Absetzungen). Sie entscheiden für jede, ob
        der Patient den Betrag selbst zahlt oder ob Sie sie ohne Rechnung abschließen.
      </p>

      {notEvaluated && (
        <Alert variant="warning">
          <CircleAlert aria-hidden="true" />
          <AlertTitle>Die Abrechnungsdatei konnte nicht als RZH-Nachweis ausgewertet werden.</AlertTitle>
          <AlertDescription className="flex flex-col items-start gap-3">
            <span>
              {fileName
                ? "Werten Sie sie erneut aus. Wenn das nicht hilft, prüfen Sie die Datei im RZH-Abgleich."
                : "Prüfen Sie die Datei im RZH-Abgleich."}
            </span>
            {fileName && (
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
