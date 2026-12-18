"use client";

import { useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "@/lib/toast";
import { messageOf } from "@/lib/error-text";
import { ArrowRight, Ban, CircleAlert, Download, FilePlus, FileText, Loader2, Lock, PencilLine, RefreshCw, TriangleAlert } from "lucide-react";
import {
  type BillingDetail,
  PdfState,
  getBillingDetailServicesAPI,
  regenerateBillingPdfAPI,
  viewBillingPdfAPI,
} from "@/lib/api";
import { formatDate, formatEuro } from "@/lib/format";
import { panelPdfAction } from "@/lib/invoice-list";
import { formatQuantity, refreshSavedLines, round2, servicesQueryKey } from "@/lib/services-edit";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

/** Sent or paid (V7): the backend refuses edits and a new PDF with the same reason. */
function lockedNote(status: string): string {
  if (status === "storniert") return "Diese Rechnung ist storniert. Sie bleibt mit ihrer Nummer und ihrem PDF unverändert.";
  return status === "paid"
    ? "Diese Rechnung ist bezahlt. Bezahlte Rechnungen können in der App nicht mehr geändert werden; das PDF wird nicht neu erstellt."
    : "Diese Rechnung ist versendet. Versendete Rechnungen können in der App nicht mehr geändert werden; das PDF wird nicht neu erstellt.";
}

/** Storno in the panel (backend PR 14); built by the list row from `lib/storno.ts`. */
export interface ExpandedRowStorno {
  action: "allowed" | "blocked" | "hidden";
  /** Why "Stornieren" is inactive (tooltip). */
  hint: string | null;
  onCancel: () => void;
  /** A cancelled invoice: the Stornorechnung's number and date. */
  cancelledBy: number | null;
  cancelledOn: string | null;
  /** m12: a cancelled invoice's korrigierte Rechnung (its `billing_detail_id`), once one exists. */
  correctionId?: string | null;
  /** "Korrigierte Rechnung ausstellen" (a cancelled invoice without one yet). */
  onCorrect?: () => void;
  correctionPending?: boolean;
  /** A korrigierte Rechnung that is still a draft: issue it (asks first). */
  onIssueCorrection?: () => void;
}

/** What the lines panel needs of an invoice; a `BillingDetail` has all of it. */
export type ExpandedRowInvoice = Pick<
  BillingDetail,
  | "billing_detail_id"
  | "event_type"
  | "billing_status"
  | "invoice_number"
  | "patient_pays"
  | "service_packet_amount"
  | "pdf_state"
  | "locked"
>;

/**
 * The lines of one invoice under its row ("Rechnungen", spec Feature 2 flow 4), read-only: lines,
 * amounts and the PDF actions. Editing happens only in the shared "Leistungen bearbeiten" dialog, so
 * there is one editor, one word per field and one amount preview (review fe10 N2, fe9 #5).
 * Sent and paid invoices are read-only (V7).
 */
export function ExpandedRow({
  billingDetail,
  onSaved,
  onEdit,
  issueHref,
  storno,
}: {
  billingDetail: ExpandedRowInvoice;
  onSaved: () => void;
  /** Opens "Leistungen bearbeiten"; absent when there is nothing to edit (locked, Leistungspaket). */
  onEdit?: () => void;
  /** A draft: step 4 of "Monat abschließen", where it is issued (the panel never issues it). */
  issueHref?: string;
  storno?: ExpandedRowStorno;
}) {
  const queryClient = useQueryClient();
  // m12: "korrigiert durch Nr. …" next to "Storniert durch …": the number of the korrigierte Rechnung.
  const correctionId = storno?.cancelledBy ? (storno.correctionId ?? null) : null;
  const correction = useQuery({
    queryKey: servicesQueryKey(correctionId ?? ""),
    queryFn: () => getBillingDetailServicesAPI(correctionId ?? ""),
    enabled: !!correctionId,
  });
  const correctionNumber = correction.data?.invoice_number ?? null;
  const id = billingDetail.billing_detail_id;
  const locked = billingDetail.locked ?? ["sent", "paid"].includes(billingDetail.billing_status);
  const [error, setError] = useState<string | null>(null);

  const { data, isLoading, isError, error: loadError, refetch } = useQuery({
    queryKey: servicesQueryKey(id),
    queryFn: () => getBillingDetailServicesAPI(id),
  });

  const services = data?.services ?? [];
  const serviceTotal = round2(services.reduce((sum, s) => sum + (s.line_total || 0), 0));
  const isSgbXI = billingDetail.event_type === "SGBXI";
  const packet = data?.service_packet_amount ?? billingDetail.service_packet_amount ?? 0;
  const invoiceAmount = data?.patient_pays ?? billingDetail.patient_pays;
  const pdfState: PdfState = data?.pdf_state ?? billingDetail.pdf_state ?? "none";
  const invoiceNumber = data?.invoice_number ?? billingDetail.invoice_number;

  const generate = useMutation({
    mutationFn: () => regenerateBillingPdfAPI(id),
    onMutate: () => setError(null),
    onSuccess: (result) => {
      const number = result.invoice_number ?? invoiceNumber;
      const again = pdfState === "current" || pdfState === "outdated";
      toast.success(number ? `PDF für Rechnung ${number} ${again ? "neu " : ""}erstellt.` : "PDF erstellt.");
      refreshSavedLines(queryClient, id);
      onSaved();
    },
    onError: (e) => setError(messageOf(e, "Das PDF konnte nicht erstellt werden. Bitte versuchen Sie es erneut.")),
  });

  const view = useMutation({
    mutationFn: () => viewBillingPdfAPI(id, invoiceNumber),
    onMutate: () => setError(null),
    onSuccess: () => {
      toast.success(invoiceNumber ? `Rechnung ${invoiceNumber} heruntergeladen.` : "Rechnung heruntergeladen.");
    },
    onError: (e) => setError(messageOf(e, "Das PDF konnte nicht heruntergeladen werden. Bitte versuchen Sie es erneut.")),
  });

  if (isLoading) {
    return (
      <div className="flex items-center justify-center gap-2 bg-surface-subtle py-5 text-table text-text-secondary" role="status">
        <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
        Leistungen werden geladen…
      </div>
    );
  }

  if (isError) {
    return (
      <div className="border-t border-border bg-surface-subtle p-5">
        <Alert variant="destructive">
          <CircleAlert strokeWidth={1.75} aria-hidden="true" />
          <AlertDescription className="flex flex-col items-start gap-3">
            <span>{messageOf(loadError, "Die Leistungen konnten nicht geladen werden.")}</span>
            <Button variant="outline" size="sm" onClick={() => refetch()}>
              Erneut laden
            </Button>
          </AlertDescription>
        </Alert>
      </div>
    );
  }

  // No number yet: creating the PDF would issue the invoice, which only step 4 does (behind its confirmation).
  const pdfAction = panelPdfAction({
    invoice_number: invoiceNumber,
    pdf_state: pdfState,
    locked,
    billing_status: billingDetail.billing_status,
  });
  const generateIcon = generate.isPending ? (
    <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden="true" />
  ) : pdfAction === "recreate" ? (
    <RefreshCw strokeWidth={1.75} aria-hidden="true" />
  ) : (
    <FileText strokeWidth={1.75} aria-hidden="true" />
  );

  return (
    <div className="flex flex-col gap-4 border-t border-border bg-surface-subtle p-5">
      {locked && billingDetail.billing_status === "storniert" && storno?.cancelledBy ? (
        <Alert>
          <Ban strokeWidth={1.75} aria-hidden="true" />
          <AlertDescription className="flex flex-col items-start gap-3">
            <span>
              Storniert durch Stornorechnung Nr. {storno.cancelledBy}
              {storno.cancelledOn ? ` vom ${formatDate(storno.cancelledOn)}` : ""}.
              {correctionId && correction.data && (
                <>
                  {" "}
                  {correctionNumber ? (
                    <Link href={`/rechnungen?q=${correctionNumber}`} className="font-medium text-primary underline-offset-4 hover:underline">
                      Korrigiert durch Rechnung Nr. {correctionNumber}
                    </Link>
                  ) : (
                    "Korrigierte Rechnung als Entwurf angelegt"
                  )}
                  .
                </>
              )}
            </span>
            {storno.onCorrect && (
              <Button onClick={storno.onCorrect} disabled={storno.correctionPending}>
                {storno.correctionPending ? (
                  <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden="true" />
                ) : (
                  <FilePlus strokeWidth={1.75} aria-hidden="true" />
                )}
                Korrigierte Rechnung ausstellen
              </Button>
            )}
          </AlertDescription>
        </Alert>
      ) : locked ? (
        <Alert>
          <Lock strokeWidth={1.75} aria-hidden="true" />
          <AlertDescription>{lockedNote(billingDetail.billing_status)}</AlertDescription>
        </Alert>
      ) : null}

      {pdfAction === "recreate" && pdfState === "outdated" && (
        <Alert variant="warning">
          <TriangleAlert strokeWidth={1.75} aria-hidden="true" />
          <AlertTitle>Das PDF zeigt noch die alten Beträge.</AlertTitle>
          <AlertDescription className="flex flex-col items-start gap-3">
            <span>
              Erstellen Sie das PDF neu, bevor Sie die Rechnung versenden. Die Rechnungsnummer {invoiceNumber} bleibt.
            </span>
            <Button onClick={() => generate.mutate()} disabled={generate.isPending}>
              {generateIcon}
              PDF neu erstellen
            </Button>
          </AlertDescription>
        </Alert>
      )}

      {error && (
        <Alert variant="destructive">
          <CircleAlert strokeWidth={1.75} aria-hidden="true" />
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      <p className="text-title font-semibold text-text-primary">Leistungen ({services.length})</p>

      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Beschreibung</TableHead>
            <TableHead className="text-right">Menge</TableHead>
            <TableHead className="text-right">Einzelpreis</TableHead>
            <TableHead className="text-right">Summe</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {services.length === 0 ? (
            <TableRow>
              <TableCell colSpan={4} className="text-center text-text-secondary">
                Keine Leistungen vorhanden.
              </TableCell>
            </TableRow>
          ) : (
            services.map((service, index) => (
              <TableRow key={`${service.service_code}-${index}`}>
                <TableCell className="whitespace-normal">
                  <span className="block text-text-primary">{service.service_description || "Ohne Beschreibung"}</span>
                  {service.service_code && (
                    <span className="block text-caption text-text-secondary tabular-nums">{service.service_code}</span>
                  )}
                </TableCell>
                <TableCell className="text-right tabular-nums">{formatQuantity(service.quantity_value)}</TableCell>
                <TableCell className="text-right tabular-nums">{formatEuro(service.unit_price)}</TableCell>
                <TableCell className="text-right tabular-nums">{formatEuro(service.line_total)}</TableCell>
              </TableRow>
            ))
          )}
        </TableBody>
      </Table>

      {/* V5: the same right-aligned, stacked totals as in "Leistungen bearbeiten", under the Summe column. */}
      <dl className="ml-auto grid w-full max-w-sm grid-cols-[1fr_auto] gap-x-6 gap-y-1.5 pr-4 text-table tabular-nums">
        <dt className="text-text-secondary">Leistungssumme</dt>
        <dd className="text-right text-text-primary">{formatEuro(serviceTotal)}</dd>
        {billingDetail.event_type !== "ServicePacket" && (
          <>
            <dt className="text-text-secondary">Von der Kasse bezahlt</dt>
            <dd className="text-right text-text-primary">{formatEuro(data?.sum_covered ?? 0)}</dd>
          </>
        )}
        {isSgbXI && (
          <>
            <dt className="text-text-secondary">Investitionskosten (6 %)</dt>
            <dd className="text-right text-text-primary">{formatEuro(round2(serviceTotal * 0.06))}</dd>
          </>
        )}
        {packet > 0 && (
          <>
            <dt className="text-text-secondary">Leistungspaket</dt>
            <dd className="text-right text-text-primary">{formatEuro(packet)}</dd>
          </>
        )}
        <dt className="mt-1 border-t border-border-default pt-2 font-semibold text-text-primary">Rechnungsbetrag</dt>
        <dd className="mt-1 border-t border-border-default pt-2 text-right font-semibold text-text-primary">{formatEuro(invoiceAmount)}</dd>
      </dl>

      <div className="flex flex-wrap gap-2">
        <Button
          variant="outline"
          onClick={() => view.mutate()}
          // An outdated PDF still exists, but it shows the old amounts: recreate it first.
          disabled={generate.isPending || view.isPending || pdfState !== "current"}
        >
          {view.isPending ? <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> : <Download strokeWidth={1.75} aria-hidden="true" />}
          PDF herunterladen
        </Button>
        {pdfAction !== null && pdfState !== "outdated" && (
          <Button variant="outline" onClick={() => generate.mutate()} disabled={generate.isPending}>
            {generateIcon}
            {pdfAction === "recreate" ? "PDF neu erstellen" : "PDF erstellen"}
          </Button>
        )}
        {storno?.onIssueCorrection && (
          <Button variant="outline" onClick={storno.onIssueCorrection}>
            Korrigierte Rechnung ausstellen
            <ArrowRight strokeWidth={1.75} aria-hidden="true" />
          </Button>
        )}
        {pdfAction === null && !invoiceNumber && issueHref && (
          <Link href={issueHref} className={buttonVariants({ variant: "outline" })}>
            Wird in „Monat abschließen“ ausgestellt
            <ArrowRight strokeWidth={1.75} aria-hidden="true" />
          </Link>
        )}
        {onEdit && (
          <Button onClick={onEdit}>
            <PencilLine strokeWidth={1.75} aria-hidden="true" />
            Leistungen bearbeiten
          </Button>
        )}
        {storno && storno.action !== "hidden" && billingDetail.billing_status !== "storniert" && (
          <StornoButton storno={storno} />
        )}
      </div>
    </div>
  );
}

/** "Stornieren", set apart on the right. Inactive with the reason as its tooltip (kept focusable). */
function StornoButton({ storno }: { storno: ExpandedRowStorno }) {
  const content = (
    <>
      <Ban strokeWidth={1.75} aria-hidden="true" />
      Stornieren
    </>
  );
  if (storno.action === "allowed") {
    return (
      <div className="ml-auto">
        <Button variant="outline" className="text-danger-foreground" onClick={storno.onCancel}>
          {content}
        </Button>
      </div>
    );
  }
  // Disabled buttons get no tooltip: keep it focusable and refuse the click instead.
  return (
    <div className="ml-auto">
      <Tooltip>
        <TooltipTrigger
          render={
            <Button
              variant="outline"
              className="cursor-not-allowed text-danger-foreground opacity-50 hover:bg-transparent"
              aria-disabled
              aria-description={storno.hint ?? undefined}
            />
          }
        >
          {content}
        </TooltipTrigger>
        <TooltipContent className="max-w-72">{storno.hint}</TooltipContent>
      </Tooltip>
    </div>
  );
}
