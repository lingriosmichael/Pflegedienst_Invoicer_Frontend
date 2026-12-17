"use client";

import { useRef } from "react";
import { useMutation } from "@tanstack/react-query";
import { CircleAlert, Loader2 } from "lucide-react";

import { updateBillingStatusAPI, type InvoiceListRow } from "@/lib/api";
import { formatCents, markPaidQuestion } from "@/lib/invoice-list";
import { toast } from "@/lib/toast";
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

/**
 * "Als bezahlt markieren" for one sent invoice, kept from the Rechnungsverwaltung
 * (Michael, 17 Dec 2026). Asks first, naming invoice and patient; the backend
 * records today as the payment day (`PATCH /billing/detail/{id}/status`).
 * No bulk action and no date field: payments get their own plan later.
 */
export function MarkPaidDialog({
  row,
  onOpenChange,
  onDone,
}: {
  /** null: closed. */
  row: InvoiceListRow | null;
  onOpenChange: (open: boolean) => void;
  onDone: () => void;
}) {
  return (
    <AlertDialog open={!!row} onOpenChange={onOpenChange}>
      {/* Keyed: a new invoice starts without the previous error. */}
      {row && <MarkPaidContent key={row.billing_detail_id} row={row} onClose={() => onOpenChange(false)} onDone={onDone} />}
    </AlertDialog>
  );
}

function MarkPaidContent({ row, onClose, onDone }: { row: InvoiceListRow; onClose: () => void; onDone: () => void }) {
  const cancelRef = useRef<HTMLButtonElement>(null);
  const mutation = useMutation({
    mutationFn: () => updateBillingStatusAPI(row.billing_detail_id, "paid"),
    onSuccess: () => {
      toast.success(`Rechnung ${row.invoice_number} als bezahlt markiert.`);
      onDone();
      onClose();
    },
  });

  return (
    <AlertDialogContent initialFocus={cancelRef}>
      <AlertDialogHeader>
        <AlertDialogTitle>{markPaidQuestion(row)}</AlertDialogTitle>
        <AlertDialogDescription>
          Als Zahlungsdatum wird heute eingetragen. Das lässt sich in der App nicht rückgängig machen.
        </AlertDialogDescription>
      </AlertDialogHeader>
      <p className="text-table font-medium tabular-nums text-text-primary">Rechnungsbetrag: {formatCents(row.amount_cents)}</p>
      {mutation.isError && (
        <Alert variant="destructive" role="alert">
          <CircleAlert aria-hidden="true" />
          <AlertDescription>
            {mutation.error instanceof Error && mutation.error.message
              ? mutation.error.message
              : "Der Status konnte nicht geändert werden. Bitte versuchen Sie es erneut."}
          </AlertDescription>
        </Alert>
      )}
      <AlertDialogFooter>
        <AlertDialogCancel ref={cancelRef} disabled={mutation.isPending}>
          Abbrechen
        </AlertDialogCancel>
        <Button onClick={() => mutation.mutate()} disabled={mutation.isPending}>
          {mutation.isPending && <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden="true" />}
          Als bezahlt markieren
        </Button>
      </AlertDialogFooter>
    </AlertDialogContent>
  );
}
