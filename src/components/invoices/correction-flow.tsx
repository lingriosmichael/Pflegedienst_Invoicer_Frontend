"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { useIsMutating, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CircleAlert, CircleCheck, Loader2, TriangleAlert, X } from "lucide-react";

import { createCorrectionAPI, getBillingDetailServicesAPI, regenerateBillingPdfAPI, type InvoiceListRow } from "@/lib/api";
import { formatEuro } from "@/lib/format";
import { EVENT_TYPE_BY_ART } from "@/lib/invoice-list";
import { refreshSavedLines, servicesQueryKey } from "@/lib/services-edit";
import { correctionIssueState, existingCorrection } from "@/lib/storno";
import { messageOf } from "@/lib/error-text";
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
import { Button, buttonVariants } from "@/components/ui/button";
import { ServicesDialog, type ServicesDialogTarget } from "./services-dialog";

/** The korrigierte Rechnung being worked on: its draft id and what the dialogs name. */
interface CorrectionTarget {
  billingDetailId: string;
  patientName: string;
  /** The cancelled invoice it corrects. */
  correctsNumber: number | null;
  editor: ServicesDialogTarget;
}

function correctionTarget(
  draftId: string,
  source: Pick<InvoiceListRow, "patient_name" | "art" | "period_start" | "period_end">,
  correctsNumber: number | null,
  servicePacketAmount?: number
): CorrectionTarget {
  const patientName = source.patient_name ?? "";
  return {
    billingDetailId: draftId,
    patientName,
    correctsNumber,
    editor: {
      billingDetailId: draftId,
      patientName,
      eventType: EVENT_TYPE_BY_ART[source.art] ?? "",
      periodStart: source.period_start,
      periodEnd: source.period_end,
      servicePacketAmount,
      heading: correctsNumber ? `Korrigierte Rechnung zu Nr. ${correctsNumber}` : "Korrigierte Rechnung",
    },
  };
}

/**
 * "Korrigierte Rechnung ausstellen" step by step (backend PR 14): the cancelled invoice's lines become a
 * draft (`POST /billing/detail/{id}/correction`), the lines editor opens on it, and closing the editor
 * asks to issue it (`POST …/regenerate-pdf`, the normal path: next number, PDF). "Später" leaves the
 * draft in the list, where its row offers the same step.
 */
export function useCorrectionFlow({ onChanged }: { onChanged: () => void }) {
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState<CorrectionTarget | null>(null);
  const [issuing, setIssuing] = useState<CorrectionTarget | null>(null);
  // Problems stay on the page (X4), with a way to the existing korrigierte Rechnung where there is one.
  const [problem, setProblem] = useState<{ text: string; existing?: CorrectionTarget; href?: string } | null>(null);
  // m6: the new number stays on the page after the dialog closes, with a way to the invoice.
  const [issued, setIssued] = useState<{ invoiceNumber: number | null; patientName: string } | null>(null);

  const create = useMutation({
    mutationFn: (row: InvoiceListRow) => createCorrectionAPI(row.billing_detail_id),
    onMutate: () => {
      setProblem(null);
      setIssued(null);
    },
    onSuccess: (result, row) => {
      setEditing(correctionTarget(result.billing_detail_id, row, row.invoice_number, result.service_packet_amount));
      onChanged();
    },
    onError: (error, row) => {
      const existing = existingCorrection(error);
      const text = messageOf(error, "Die korrigierte Rechnung konnte nicht angelegt werden. Bitte versuchen Sie es erneut.");
      if (existing?.invoiceNumber) {
        setProblem({ text, href: `/rechnungen?q=${existing.invoiceNumber}` });
      } else if (existing) {
        setProblem({ text, existing: correctionTarget(existing.billingDetailId, row, row.invoice_number) });
      } else {
        setProblem({ text });
      }
      onChanged();
    },
  });

  /** Starts with a cancelled invoice. */
  const start = (row: InvoiceListRow) => {
    if (!create.isPending) create.mutate(row);
  };

  /** "Korrigierte Rechnung ausstellen" on a korrigierte Rechnung that is still a draft. */
  const issue = (row: InvoiceListRow) => {
    setProblem(null);
    setIssued(null);
    setIssuing(correctionTarget(row.billing_detail_id, row, row.related_invoice_number ?? null, row.service_packet_cents / 100));
  };

  const element = (
    <>
      {issued && (
        <Alert variant="success" role="status" className="pr-12">
          <CircleCheck aria-hidden="true" />
          <AlertDescription className="flex flex-col items-start gap-3 text-text-primary">
            <span>
              {issued.invoiceNumber
                ? `Korrigierte Rechnung Nr. ${issued.invoiceNumber} ausgestellt`
                : "Korrigierte Rechnung ausgestellt"}
              {issued.patientName ? ` · ${issued.patientName}` : ""}
            </span>
            {issued.invoiceNumber && (
              <Link
                href={`/rechnungen?q=${issued.invoiceNumber}`}
                className={buttonVariants({ variant: "outline", size: "sm" })}
                onClick={() => setIssued(null)}
              >
                Rechnung Nr. {issued.invoiceNumber} zeigen
              </Link>
            )}
          </AlertDescription>
          <Button
            variant="ghost"
            size="icon-sm"
            className="absolute top-2 right-2"
            aria-label="Hinweis schließen"
            onClick={() => setIssued(null)}
          >
            <X strokeWidth={1.75} aria-hidden="true" />
          </Button>
        </Alert>
      )}
      {problem && (
        <Alert variant="warning" role="alert" className="pr-12">
          <TriangleAlert aria-hidden="true" />
          <AlertDescription className="flex flex-col items-start gap-3">
            <span>{problem.text}</span>
            {problem.existing && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setEditing(problem.existing ?? null);
                  setProblem(null);
                }}
              >
                Entwurf öffnen
              </Button>
            )}
            {problem.href && (
              <Link href={problem.href} className={buttonVariants({ variant: "outline", size: "sm" })} onClick={() => setProblem(null)}>
                Korrigierte Rechnung zeigen
              </Link>
            )}
          </AlertDescription>
          <Button
            variant="ghost"
            size="icon-sm"
            className="absolute top-2 right-2"
            aria-label="Hinweis schließen"
            onClick={() => setProblem(null)}
          >
            <X strokeWidth={1.75} aria-hidden="true" />
          </Button>
        </Alert>
      )}
      <ServicesDialog
        target={editing?.editor ?? null}
        onOpenChange={(open) => {
          if (open || !editing) return;
          // Next step: issue it (or "Später").
          setIssuing(editing);
          setEditing(null);
        }}
        onSaved={() => {
          refreshSavedLines(queryClient, editing?.billingDetailId ?? "");
          onChanged();
        }}
      />
      <IssueCorrectionDialog
        target={issuing}
        onOpenChange={(open) => !open && setIssuing(null)}
        onDone={onChanged}
        onIssued={(invoiceNumber, patientName) => setIssued({ invoiceNumber, patientName })}
      />
    </>
  );

  return { start, issue, pendingId: create.isPending ? (create.variables?.billing_detail_id ?? null) : null, element };
}

function IssueCorrectionDialog({
  target,
  onOpenChange,
  onDone,
  onIssued,
}: {
  target: CorrectionTarget | null;
  onOpenChange: (open: boolean) => void;
  onDone: () => void;
  onIssued: (invoiceNumber: number | null, patientName: string) => void;
}) {
  // While "Ausstellen" runs, Escape and outside clicks are ignored: the dialog shows how it ends.
  const issuingNow = useIsMutating({ mutationKey: issueMutationKey(target?.billingDetailId ?? "") }) > 0;
  return (
    <AlertDialog open={!!target} onOpenChange={(open) => (open || !issuingNow) && onOpenChange(open)}>
      {target && (
        <IssueCorrectionContent
          key={target.billingDetailId}
          target={target}
          onClose={() => onOpenChange(false)}
          onDone={onDone}
          onIssued={onIssued}
        />
      )}
    </AlertDialog>
  );
}

const issueMutationKey = (billingDetailId: string) => ["issue-correction", billingDetailId] as const;

function IssueCorrectionContent({
  target,
  onClose,
  onDone,
  onIssued,
}: {
  target: CorrectionTarget;
  onClose: () => void;
  onDone: () => void;
  onIssued: (invoiceNumber: number | null, patientName: string) => void;
}) {
  const queryClient = useQueryClient();
  const cancelRef = useRef<HTMLButtonElement>(null);
  // The amount after any edit in the lines editor. Read fresh on every opening, never from the cache
  // alone: a stale draft may already be issued (another window), and regenerate-pdf would render it
  // again with a new date. "Ausstellen" stays off until this fresh read is in.
  const lines = useQuery({
    queryKey: servicesQueryKey(target.billingDetailId),
    queryFn: () => getBillingDetailServicesAPI(target.billingDetailId),
    staleTime: 0,
    refetchOnMount: "always",
  });
  const state = correctionIssueState(lines);
  const mutation = useMutation({
    mutationKey: issueMutationKey(target.billingDetailId),
    mutationFn: () => regenerateBillingPdfAPI(target.billingDetailId),
    onSuccess: (result) => {
      toast.success(
        result.invoice_number ? `Korrigierte Rechnung Nr. ${result.invoice_number} ausgestellt.` : "Korrigierte Rechnung ausgestellt."
      );
      refreshSavedLines(queryClient, target.billingDetailId);
      onIssued(result.invoice_number ?? null, target.patientName);
      onDone();
      onClose();
    },
  });

  return (
    <AlertDialogContent initialFocus={cancelRef}>
      <AlertDialogHeader>
        <AlertDialogTitle>
          {state.kind === "issued" ? `Bereits ausgestellt als Nr. ${state.invoiceNumber}` : "Korrigierte Rechnung ausstellen?"}
        </AlertDialogTitle>
        <AlertDialogDescription className={state.kind === "issued" ? undefined : "sr-only"}>
          {state.kind === "issued" ? "Sie wird nicht noch einmal ausgestellt." : "Korrigierte Rechnung ausstellen"}
        </AlertDialogDescription>
      </AlertDialogHeader>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 rounded-lg border border-border-subtle bg-surface-subtle px-4 py-3 text-table tabular-nums">
        <dt className="text-text-secondary">Patient</dt>
        <dd className="font-medium text-text-primary">{target.patientName || "–"}</dd>
        {target.correctsNumber && (
          <>
            <dt className="text-text-secondary">Korrigiert</dt>
            <dd className="text-text-primary">Rechnung Nr. {target.correctsNumber}</dd>
          </>
        )}
        <dt className="text-text-secondary">Betrag</dt>
        <dd className="font-semibold text-text-primary">
          {/* The amount shown is the one from the fresh read, the one "Ausstellen" confirms. */}
          {lines.data && (state.kind === "ready" || state.kind === "issued") ? (
            formatEuro(lines.data.patient_pays)
          ) : state.kind === "error" ? (
            "–"
          ) : (
            <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-label="Wird geladen" />
          )}
        </dd>
      </dl>
      {mutation.isError && (
        <Alert variant="destructive" role="alert">
          <CircleAlert aria-hidden="true" />
          <AlertDescription>
            {messageOf(mutation.error, "Die korrigierte Rechnung konnte nicht ausgestellt werden. Bitte versuchen Sie es erneut.")}
          </AlertDescription>
        </Alert>
      )}
      <AlertDialogFooter>
        {/* Issued meanwhile: closing reloads the list, so the stale draft row goes away. */}
        <AlertDialogCancel ref={cancelRef} disabled={mutation.isPending} onClick={state.kind === "issued" ? onDone : undefined}>
          {state.kind === "issued" ? "Schließen" : "Später"}
        </AlertDialogCancel>
        {state.kind !== "issued" && (
          // Off until the amount is loaded: staff confirm the amount they see.
          <Button onClick={() => mutation.mutate()} disabled={mutation.isPending || state.kind !== "ready"}>
            {mutation.isPending && <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden="true" />}
            Ausstellen
          </Button>
        )}
      </AlertDialogFooter>
    </AlertDialogContent>
  );
}
