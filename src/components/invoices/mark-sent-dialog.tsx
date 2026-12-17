"use client";

import { useId, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { CircleAlert, Info, Loader2 } from "lucide-react";

import { markInvoicesSentAPI, type InvoiceListRow, type MarkInvoicesSentResult } from "@/lib/api";
import { formatCents, isoDay, plural, reasonSummary, sendBlocker } from "@/lib/invoice-list";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";

function title(eligible: InvoiceListRow[]): string {
  const sum = formatCents(eligible.reduce((total, row) => total + row.amount_cents, 0));
  if (eligible.length === 1 && eligible[0].invoice_number) {
    return `Rechnung ${eligible[0].invoice_number} als versendet markieren (${sum})?`;
  }
  return `${plural(eligible.length, "Rechnung", "Rechnungen")} als versendet markieren (${sum})?`;
}

/**
 * "Als versendet markieren" for one row or the selection (spec Feature 2, flow 5):
 * one dialog with a date (default today, not in the future). Only issued
 * invoices with a current PDF are sent to the backend; the dialog names how
 * many of the selection are left out and why. Bezahlt is not offered (D7).
 */
export function MarkSentDialog({
  rows,
  onOpenChange,
  onDone,
  finalFocus,
}: {
  /** null: closed. */
  rows: InvoiceListRow[] | null;
  onOpenChange: (open: boolean) => void;
  onDone: (result: MarkInvoicesSentResult) => void;
  /** m9: where focus goes on close when the button that opened the dialog is gone (selection cleared). */
  finalFocus?: () => HTMLElement | null;
}) {
  return (
    <Dialog open={!!rows} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg" finalFocus={finalFocus ? () => finalFocus() ?? true : undefined}>
        {/* Keyed by the selection: every opening starts with today's date. */}
        {rows && (
          <MarkSentForm
            key={rows.map((row) => row.billing_detail_id).join(",")}
            rows={rows}
            onClose={() => onOpenChange(false)}
            onDone={onDone}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function MarkSentForm({
  rows,
  onClose,
  onDone,
}: {
  rows: InvoiceListRow[];
  onClose: () => void;
  onDone: (result: MarkInvoicesSentResult) => void;
}) {
  const dateId = useId();
  const errorId = useId();
  const today = isoDay();
  const [date, setDate] = useState(today);

  const eligible = rows.filter((row) => sendBlocker(row) === null);
  const leftOut = rows.map(sendBlocker).filter((reason): reason is NonNullable<typeof reason> => reason !== null);
  // Issued after the chosen day: the backend skips them ("Datum vor dem Ausstellungsdatum").
  const issuedLater = eligible.filter((row) => row.issued_at && date && row.issued_at.slice(0, 10) > date).length;

  const dateError = !date
    ? "Bitte geben Sie das Versanddatum ein."
    : date > today
      ? "Das Datum darf nicht in der Zukunft liegen."
      : null;

  const mutation = useMutation({
    mutationFn: () => markInvoicesSentAPI(eligible.map((row) => row.billing_detail_id), date),
    onSuccess: (result) => {
      onDone(result);
      onClose();
    },
  });

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (!dateError && eligible.length > 0 && !mutation.isPending) mutation.mutate();
      }}
    >
      <DialogHeader>
        <DialogTitle className="pr-8">
          {eligible.length > 0 ? title(eligible) : "Keine Rechnung kann als versendet markiert werden"}
        </DialogTitle>
        <DialogDescription>
          {eligible.length > 0
            ? "Danach lassen sich Leistungen und PDF dieser Rechnungen in der App nicht mehr ändern."
            : "Als versendet markieren lassen sich nur ausgestellte Rechnungen mit aktuellem PDF."}
        </DialogDescription>
      </DialogHeader>

      {leftOut.length > 0 && (
        <Alert>
          <Info strokeWidth={1.75} aria-hidden="true" />
          <AlertDescription>
            {eligible.length > 0
              ? `${plural(leftOut.length, "ausgewählte Rechnung wird", "ausgewählte Rechnungen werden")} nicht markiert: ${reasonSummary(leftOut)}.`
              : `Ausgewählt: ${reasonSummary(leftOut)}.`}
          </AlertDescription>
        </Alert>
      )}

      {eligible.length > 0 && (
        <div className="flex flex-col gap-1.5">
          <label htmlFor={dateId} className="text-label font-medium text-text-primary">
            Versendet am
          </label>
          <Input
            id={dateId}
            type="date"
            required
            max={today}
            value={date}
            onChange={(e) => setDate(e.target.value)}
            aria-invalid={!!dateError}
            aria-describedby={dateError ? errorId : undefined}
            className="w-48 tabular-nums"
          />
          {dateError ? (
            <p id={errorId} className="text-label text-danger-foreground">
              {dateError}
            </p>
          ) : issuedLater > 0 ? (
            <p className="text-label text-warning-foreground">
              {plural(issuedLater, "Rechnung wurde", "Rechnungen wurden")} erst nach diesem Datum ausgestellt und{" "}
              {issuedLater === 1 ? "wird" : "werden"} nicht markiert.
            </p>
          ) : null}
        </div>
      )}

      {mutation.isError && (
        <Alert variant="destructive" role="alert">
          <CircleAlert aria-hidden="true" />
          <AlertDescription>
            {mutation.error instanceof Error
              ? mutation.error.message
              : "Das hat nicht geklappt. Bitte versuchen Sie es erneut."}
          </AlertDescription>
        </Alert>
      )}

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose} disabled={mutation.isPending}>
          Abbrechen
        </Button>
        {eligible.length > 0 && (
          <Button type="submit" disabled={!!dateError || mutation.isPending}>
            {mutation.isPending && <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden="true" />}
            Als versendet markieren
          </Button>
        )}
      </DialogFooter>
    </form>
  );
}
