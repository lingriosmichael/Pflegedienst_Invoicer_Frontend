"use client";

import { useRef, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { CircleAlert, FileText, Loader2 } from "lucide-react";

import {
  getSamePeriodConflictsAPI,
  resolveSamePeriodConflictAPI,
  type SamePeriodConflict,
  type SamePeriodEntry,
} from "@/lib/api";
import { messageOf } from "@/lib/error-text";
import { formatCents } from "@/lib/invoice-list";
import { conflictAccountLabel, entryFileName, keepBlockedText, lineKey } from "@/lib/same-period";
import { toast } from "@/lib/toast";
import { cn } from "@/lib/utils";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";

type Choice = { conflict: SamePeriodConflict; keep: SamePeriodEntry };

/**
 * Step 1: entries two files of the month bill differently for the same
 * patient, Pflegekonto and period (RZH corrected a section in its second
 * file). The newer one is held back from drafts until staff keep one; the
 * other is removed (backend PR 13). Lines only one entry has are marked.
 */
export function SamePeriodConflicts({
  month,
  count,
  disabled,
  onResolved,
}: {
  month: string;
  /** From the summary: refetches the list when it changes. */
  count: number;
  disabled: boolean;
  onResolved: () => Promise<unknown>;
}) {
  const [choice, setChoice] = useState<Choice | null>(null);
  const conflicts = useQuery({
    queryKey: ["same-period-conflicts", month, count],
    queryFn: () => getSamePeriodConflictsAPI(month),
    // Names and amounts: read on request, not kept around.
    staleTime: 0,
    gcTime: 0,
  });

  return (
    <section className="flex flex-col gap-3" aria-labelledby="unterschiedliche-eintraege">
      <h3 id="unterschiedliche-eintraege" className="flex items-center gap-2 text-table font-semibold text-text-primary">
        <CircleAlert className="size-4 shrink-0 text-warning-foreground" strokeWidth={2} aria-hidden="true" />
        {count === 1 ? "1 Eintrag steht" : `${count} Einträge stehen`} in beiden Dateien unterschiedlich
      </h3>
      {conflicts.isPending ? (
        <div className="flex flex-col gap-2" aria-hidden="true">
          {Array.from({ length: Math.min(count, 2) }).map((_, i) => (
            <Skeleton key={i} className="h-40 w-full rounded-lg" />
          ))}
        </div>
      ) : conflicts.isError ? (
        <p className="text-label text-danger-foreground">
          Die unterschiedlichen Einträge konnten nicht geladen werden.{" "}
          <Button variant="link" size="sm" className="h-auto px-0" onClick={() => conflicts.refetch()}>
            Erneut laden
          </Button>
        </p>
      ) : (
        <ul className="flex flex-col gap-3">
          {conflicts.data.conflicts.map((conflict) => (
            <ConflictItem
              key={conflict.care_event_id}
              conflict={conflict}
              disabled={disabled}
              onKeep={(keep) => setChoice({ conflict, keep })}
            />
          ))}
        </ul>
      )}

      <AlertDialog open={!!choice} onOpenChange={(open) => !open && setChoice(null)}>
        {choice && (
          <KeepDialog
            key={choice.keep.care_event_id}
            choice={choice}
            onClose={() => setChoice(null)}
            onDone={async () => {
              await onResolved();
              await conflicts.refetch();
            }}
          />
        )}
      </AlertDialog>
    </section>
  );
}

function ConflictItem({
  conflict,
  disabled,
  onKeep,
}: {
  conflict: SamePeriodConflict;
  disabled: boolean;
  onKeep: (entry: SamePeriodEntry) => void;
}) {
  const period = [conflict.period_start_date, conflict.period_end_date].filter(Boolean).join(" – ");
  return (
    <li className="flex flex-col gap-3 rounded-lg border border-border-default px-4 py-3">
      <p className="text-table">
        <span className="font-medium text-text-primary">{conflict.patient_name}</span>
        <span className="text-text-secondary">
          {" · "}
          {conflictAccountLabel(conflict.event_type)}
          {period && ` · ${period}`}
        </span>
      </p>
      <div className="grid gap-3 md:grid-cols-2">
        {conflict.entries.map((entry) => {
          const others = conflict.entries.filter((other) => other.care_event_id !== entry.care_event_id);
          const otherLines = new Set(others.flatMap((other) => other.services.map(lineKey)));
          const blocked = keepBlockedText(entry, conflict.entries);
          const fileName = entryFileName(entry);
          return (
            <div key={entry.care_event_id} className="flex flex-col gap-2 rounded-lg bg-surface-subtle px-3 py-3">
              <p className="flex items-center gap-2 text-label font-medium text-text-primary">
                <FileText className="size-3.5 shrink-0 text-text-secondary" strokeWidth={1.75} aria-hidden="true" />
                <span className="min-w-0 truncate" title={fileName}>
                  {fileName}
                </span>
              </p>
              <ul className="flex flex-col gap-0.5 text-label text-text-secondary tabular-nums" aria-label={`Leistungen aus ${fileName}`}>
                {entry.services.map((line, i) => {
                  const differs = !otherLines.has(lineKey(line));
                  return (
                    <li key={i} className={cn("flex gap-3", differs && "font-medium text-warning-foreground")}>
                      <span className="min-w-0 flex-1">
                        {line.quantity_value !== null && `${String(line.quantity_value).replace(".", ",")} × `}
                        {line.service_description || line.service_code}
                        {differs && <span className="sr-only"> (nur in dieser Datei)</span>}
                      </span>
                      <span>{formatCents(line.line_total_cents)}</span>
                    </li>
                  );
                })}
              </ul>
              <p className="flex gap-3 border-t border-border-subtle pt-2 text-label tabular-nums">
                <span className="flex-1 text-text-secondary">Kasse {formatCents(entry.sum_covered_cents)}</span>
                <span className="font-medium text-text-primary">Gesamt {formatCents(entry.sum_total_cents)}</span>
              </p>
              {entry.invoice_number && (
                <p className="text-label text-text-secondary">Rechnung Nr. {entry.invoice_number} ausgestellt</p>
              )}
              <Button
                variant="outline"
                size="sm"
                className="mt-1 w-fit"
                disabled={disabled || blocked !== null}
                onClick={() => onKeep(entry)}
              >
                Diesen behalten
                <span className="sr-only">: {fileName}</span>
              </Button>
              {blocked && <p className="text-label text-text-secondary">{blocked}</p>}
            </div>
          );
        })}
      </div>
    </li>
  );
}

function KeepDialog({ choice, onClose, onDone }: { choice: Choice; onClose: () => void; onDone: () => Promise<void> }) {
  const cancelRef = useRef<HTMLButtonElement>(null);
  const { conflict, keep } = choice;
  const removed = conflict.entries.filter((entry) => entry.care_event_id !== keep.care_event_id);
  const mutation = useMutation({
    mutationFn: () => resolveSamePeriodConflictAPI(conflict.care_event_id, keep.care_event_id),
    onSuccess: async () => {
      toast.success(`Eintrag aus ${entryFileName(keep)} behalten.`);
      onClose();
      await onDone();
    },
  });

  return (
    <AlertDialogContent initialFocus={cancelRef}>
      <AlertDialogHeader>
        <AlertDialogTitle>Eintrag aus {entryFileName(keep)} behalten?</AlertDialogTitle>
        <AlertDialogDescription>
          {conflict.patient_name}, {conflictAccountLabel(conflict.event_type)}: der Eintrag aus{" "}
          {removed.map(entryFileName).join(" und ")} wird entfernt. Das lässt sich nicht rückgängig machen.
        </AlertDialogDescription>
      </AlertDialogHeader>
      <p className="text-table font-medium tabular-nums text-text-primary">Gesamt: {formatCents(keep.sum_total_cents)}</p>
      {mutation.isError && (
        <Alert variant="destructive" role="alert">
          <CircleAlert aria-hidden="true" />
          <AlertDescription>{messageOf(mutation.error, "Das hat nicht geklappt. Bitte versuchen Sie es erneut.")}</AlertDescription>
        </Alert>
      )}
      <AlertDialogFooter>
        <AlertDialogCancel ref={cancelRef} disabled={mutation.isPending}>
          Abbrechen
        </AlertDialogCancel>
        <Button onClick={() => mutation.mutate()} disabled={mutation.isPending}>
          {mutation.isPending && <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden="true" />}
          Behalten
        </Button>
      </AlertDialogFooter>
    </AlertDialogContent>
  );
}
