"use client";

import { useId, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { CircleAlert, CircleCheck, Download, Eye, FilePlus, FileText, Loader2, TriangleAlert } from "lucide-react";

import {
  cancelInvoiceAPI,
  createStornoPdfAPI,
  downloadStornoPdfAPI,
  openStornoPdfAPI,
  type InvoiceListRow,
  type StornoView,
} from "@/lib/api";
import { formatDate } from "@/lib/format";
import { formatCents } from "@/lib/invoice-list";
import { REASON_MAX, cleanReason, reasonProblem, stornoRefusal, type StornoRefusal } from "@/lib/storno";
import { messageOf } from "@/lib/error-text";
import { toast } from "@/lib/toast";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

/**
 * "Stornieren" (backend PR 14): names patient, number, date and amount, asks for the reason and creates
 * the Stornorechnung. Afterwards it shows the new number and its PDF, and offers the next step,
 * "Korrigierte Rechnung ausstellen".
 */
export function StornoDialog({
  row,
  onOpenChange,
  onChanged,
  onCorrect,
}: {
  /** The invoice to cancel; null: closed. */
  row: InvoiceListRow | null;
  onOpenChange: (open: boolean) => void;
  /** The list changed (Storno created, or a refusal that needs a reload). */
  onChanged: () => void;
  /** "Korrigierte Rechnung ausstellen" for the cancelled invoice. */
  onCorrect: (row: InvoiceListRow) => void;
}) {
  return (
    <Dialog open={!!row} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        {/* Keyed: every opening starts with an empty reason. */}
        {row && (
          <StornoForm
            key={row.billing_detail_id}
            row={row}
            onClose={() => onOpenChange(false)}
            onChanged={onChanged}
            onCorrect={() => onCorrect(row)}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function StornoForm({
  row,
  onClose,
  onChanged,
  onCorrect,
}: {
  row: InvoiceListRow;
  onClose: () => void;
  onChanged: () => void;
  onCorrect: () => void;
}) {
  const reasonId = useId();
  const errorId = useId();
  const [reason, setReason] = useState("");
  const [touched, setTouched] = useState(false);
  const [refusal, setRefusal] = useState<StornoRefusal | null>(null);
  const [done, setDone] = useState<{ storno: StornoView; pdfError: string | null } | null>(null);

  const problem = reasonProblem(reason);
  const showProblem = touched && problem;
  const length = cleanReason(reason).length;

  const mutation = useMutation({
    mutationFn: () => cancelInvoiceAPI(row.billing_detail_id, cleanReason(reason), row.invoice_number),
    onMutate: () => setRefusal(null),
    onSuccess: (result) => {
      setDone({ storno: result.storno, pdfError: result.pdf_error });
      onChanged();
    },
    onError: (error) => {
      const outcome = stornoRefusal(error, row.invoice_number);
      setRefusal(outcome);
      if (outcome.reload) onChanged();
    },
  });

  if (done) {
    return <StornoDone row={row} storno={done.storno} pdfError={done.pdfError} onClose={onClose} onChanged={onChanged} onCorrect={onCorrect} />;
  }

  const blocked = !!refusal?.reload;
  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    setTouched(true);
    if (problem || mutation.isPending || blocked) return;
    mutation.mutate();
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
      <DialogHeader>
        <DialogTitle>Rechnung {row.invoice_number} stornieren?</DialogTitle>
        <DialogDescription className="sr-only">Grund angeben und Stornorechnung erstellen.</DialogDescription>
      </DialogHeader>

      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 rounded-lg border border-border-subtle bg-surface-subtle px-4 py-3 text-table tabular-nums">
        <dt className="text-text-secondary">Patient</dt>
        <dd className="font-medium text-text-primary">{row.patient_name ?? "–"}</dd>
        <dt className="text-text-secondary">Rechnungsnummer</dt>
        <dd className="text-text-primary">{row.invoice_number}</dd>
        <dt className="text-text-secondary">Rechnungsdatum</dt>
        <dd className="text-text-primary">{formatDate(row.issued_at)}</dd>
        <dt className="text-text-secondary">Betrag</dt>
        <dd className="font-semibold text-text-primary">{formatCents(row.amount_cents)}</dd>
      </dl>

      <div className="flex flex-col gap-1.5">
        <div className="flex items-baseline justify-between gap-3">
          <Label htmlFor={reasonId}>Grund</Label>
          <span className="text-caption text-text-secondary tabular-nums" aria-hidden="true">
            {length} / {REASON_MAX}
          </span>
        </div>
        <Textarea
          id={reasonId}
          value={reason}
          autoFocus
          rows={3}
          maxLength={REASON_MAX + 200}
          placeholder="z. B. Falscher Leistungszeitraum"
          disabled={mutation.isPending || blocked}
          aria-invalid={showProblem ? true : undefined}
          aria-describedby={showProblem ? errorId : undefined}
          onChange={(event) => {
            setReason(event.target.value);
            if (refusal?.kind === "reason") setRefusal(null);
          }}
          onBlur={() => reason && setTouched(true)}
        />
        {showProblem && (
          <p id={errorId} className="text-label text-danger-foreground">
            {problem}
          </p>
        )}
      </div>

      {refusal && (
        <Alert variant={refusal.reload ? "warning" : "destructive"} role="alert">
          {refusal.reload ? <TriangleAlert aria-hidden="true" /> : <CircleAlert aria-hidden="true" />}
          <AlertDescription>{refusal.message}</AlertDescription>
        </Alert>
      )}

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose} disabled={mutation.isPending}>
          {blocked ? "Schließen" : "Abbrechen"}
        </Button>
        {!blocked && (
          <Button type="submit" variant="destructive" disabled={mutation.isPending}>
            {mutation.isPending && <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden="true" />}
            Stornieren
          </Button>
        )}
      </DialogFooter>
    </form>
  );
}

function StornoDone({
  row,
  storno: initial,
  pdfError: initialPdfError,
  onClose,
  onChanged,
  onCorrect,
}: {
  row: InvoiceListRow;
  storno: StornoView;
  pdfError: string | null;
  onClose: () => void;
  onChanged: () => void;
  onCorrect: () => void;
}) {
  const [storno, setStorno] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const label = `Stornorechnung ${storno.invoice_number}`;

  const createPdf = useMutation({
    mutationFn: () => createStornoPdfAPI(storno.storno_id),
    onMutate: () => setError(null),
    onSuccess: (result) => {
      setStorno(result.storno);
      toast.success(`PDF für ${label} erstellt.`);
      onChanged();
    },
    onError: (e) => setError(messageOf(e, "Das PDF konnte nicht erstellt werden. Bitte versuchen Sie es erneut.")),
  });
  const download = useMutation({
    mutationFn: () => downloadStornoPdfAPI(storno.storno_id, storno.invoice_number),
    onMutate: () => setError(null),
    onSuccess: () => toast.success(`${label} heruntergeladen.`),
    onError: (e) => setError(messageOf(e, "Das PDF konnte nicht heruntergeladen werden. Bitte versuchen Sie es erneut.")),
  });
  const view = useMutation({
    mutationFn: (target: Window | null) => openStornoPdfAPI(storno.storno_id, target, storno.invoice_number),
    onMutate: () => setError(null),
    onSuccess: (how) => how === "downloaded" && toast.success(`${label} heruntergeladen.`),
    onError: (e) => setError(messageOf(e, "Das PDF konnte nicht geöffnet werden. Bitte versuchen Sie es erneut.")),
  });
  const pdfMissing = !storno.pdf_available;

  return (
    <div className="flex flex-col gap-4">
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2">
          <CircleCheck className="size-5 text-success-foreground" strokeWidth={1.75} aria-hidden="true" />
          Rechnung {row.invoice_number} storniert
        </DialogTitle>
        <DialogDescription className="sr-only">Die Stornorechnung ist erstellt.</DialogDescription>
      </DialogHeader>

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border-subtle bg-surface-subtle px-4 py-3">
        <div className="flex flex-col gap-0.5 tabular-nums" role="status">
          <span className="text-table font-semibold text-text-primary">Stornorechnung Nr. {storno.invoice_number}</span>
          <span className="text-label text-text-secondary">
            {formatCents(storno.amount_cents)} · {formatDate(storno.storno_date)}
          </span>
        </div>
        {!pdfMissing && (
          <div className="flex gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={view.isPending}
              onClick={() => {
                // Opened on the click itself, so the browser does not block it as a pop-up.
                const target = window.open("", "_blank");
                view.mutate(target);
              }}
            >
              {view.isPending ? <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> : <Eye strokeWidth={1.75} aria-hidden="true" />}
              PDF ansehen
            </Button>
            <Button variant="outline" size="sm" disabled={download.isPending} onClick={() => download.mutate()}>
              {download.isPending ? <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> : <Download strokeWidth={1.75} aria-hidden="true" />}
              Herunterladen
            </Button>
          </div>
        )}
      </div>

      {pdfMissing && (
        <Alert variant="warning" role="alert">
          <TriangleAlert aria-hidden="true" />
          <AlertDescription className="flex flex-col items-start gap-3">
            <span>{initialPdfError ?? "Für diese Stornorechnung gibt es noch kein PDF."}</span>
            <Button variant="outline" size="sm" onClick={() => createPdf.mutate()} disabled={createPdf.isPending}>
              {createPdf.isPending ? <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> : <FileText strokeWidth={1.75} aria-hidden="true" />}
              PDF erstellen
            </Button>
          </AlertDescription>
        </Alert>
      )}

      {error && (
        <Alert variant="destructive" role="alert">
          <CircleAlert aria-hidden="true" />
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      <DialogFooter>
        <Button variant="outline" onClick={onClose}>
          Schließen
        </Button>
        <Button onClick={onCorrect}>
          <FilePlus strokeWidth={1.75} aria-hidden="true" />
          Korrigierte Rechnung ausstellen
        </Button>
      </DialogFooter>
    </div>
  );
}
