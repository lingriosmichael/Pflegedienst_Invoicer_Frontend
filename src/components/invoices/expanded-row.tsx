"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "@/lib/toast";
import { ArrowRight, Download, FileText, Loader2, Lock, RefreshCw, Save, Trash2, TriangleAlert } from "lucide-react";
import {
  type BillingDetail,
  PdfState,
  ServiceItem,
  getBillingDetailServicesAPI,
  updateBillingDetailServicesAPI,
  regenerateBillingPdfAPI,
  viewBillingPdfAPI,
} from "@/lib/api";
import { panelPdfAction } from "@/lib/invoice-list";
import { servicesQueryKey } from "@/lib/services-edit";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { MoneyInput } from "@/components/ui/money-input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

const euro = new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR" });

/** Sent or paid (V7): the backend refuses edits and a new PDF with the same reason. */
function lockedNote(status: string): string {
  return status === "paid"
    ? "Diese Rechnung ist bezahlt. Bezahlte Rechnungen können in der App nicht mehr geändert werden; das PDF wird nicht neu erstellt."
    : "Diese Rechnung ist versendet. Versendete Rechnungen können in der App nicht mehr geändert werden; das PDF wird nicht neu erstellt.";
}

/** What the lines panel needs of an invoice; a `BillingDetail` has all of it. */
export type ExpandedRowInvoice = Pick<
  BillingDetail,
  | "billing_detail_id"
  | "event_type"
  | "billing_status"
  | "invoice_number"
  | "sum_covered"
  | "patient_pays"
  | "service_packet_amount"
  | "pdf_state"
  | "locked"
>;

/**
 * The lines of one invoice under its row ("Rechnungen", spec Feature 2 flow 4):
 * edit quantities and "Abgedeckter Betrag", save, create or recreate the PDF.
 * Sent and paid invoices are read-only (V7).
 */
export function ExpandedRow({
  billingDetail,
  onSaved,
  issueHref,
}: {
  billingDetail: ExpandedRowInvoice;
  onSaved: () => void;
  /** A draft: step 4 of "Monat abschließen", where it is issued (the panel never issues it). */
  issueHref?: string;
}) {
  const queryClient = useQueryClient();
  const locked = billingDetail.locked ?? ["sent", "paid"].includes(billingDetail.billing_status);
  const readOnly = locked || billingDetail.event_type === "ServicePacket";
  const [services, setServices] = useState<ServiceItem[]>([]);
  const [sumCovered, setSumCovered] = useState<number | null>(billingDetail.sum_covered || 0);

  const { data, isLoading } = useQuery({
    queryKey: servicesQueryKey(billingDetail.billing_detail_id),
    queryFn: () => getBillingDetailServicesAPI(billingDetail.billing_detail_id),
  });

  useEffect(() => {
    if (data) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- intentional: seed local editable draft state once the async fetch resolves
      setServices(data.services);
      // Seed from the fresh fetch, not the parent prop, which may still be stale right after a save.
      setSumCovered(data.sum_covered || 0);
    }
  }, [data]);

  const newTotal = useMemo(
    () => Math.round(services.reduce((sum, s) => sum + (s.line_total || 0), 0) * 100) / 100,
    [services]
  );

  // Unsaved changes: only then is the amount a preview; otherwise it is the backend's
  // `patient_pays`, the same amount as in the table, the issue page and on the PDF.
  const dirty =
    !!data && (JSON.stringify(services) !== JSON.stringify(data.services) || sumCovered !== (data.sum_covered || 0));

  // Mirrors backend update_services: SGBXI adds 6% Investitionskosten, Entleistung is fully covered until RZH.
  const isSgbXI = billingDetail.event_type === "SGBXI";
  const isEntleistung = billingDetail.event_type === "Entleistung";
  const covered = sumCovered ?? 0;
  const investment = isSgbXI ? Math.round(newTotal * 0.06 * 100) / 100 : 0;
  const amountOwed = isEntleistung
    ? 0
    : Math.round(Math.max(0, newTotal - covered + investment) * 100) / 100;
  const packet = billingDetail.service_packet_amount || 0;
  const patientPays = dirty
    ? Math.round((amountOwed + packet) * 100) / 100
    : (data?.patient_pays ?? billingDetail.patient_pays);

  const pdfState: PdfState = data?.pdf_state ?? billingDetail.pdf_state ?? "none";
  const invoiceNumber = data?.invoice_number ?? billingDetail.invoice_number;

  const sumCoveredError =
    sumCovered === null
      ? "Bitte geben Sie einen Betrag wie 1.497,00 ein."
      : sumCovered > newTotal
        ? "Abgedeckter Betrag darf die Leistungssumme nicht übersteigen."
        : null;
  const hasInvalidQuantity = services.some((s) => s.quantity_value < 0);
  const canSubmit = !sumCoveredError && !hasInvalidQuantity;

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: servicesQueryKey(billingDetail.billing_detail_id) });
    onSaved();
  };

  const saveMutation = useMutation({
    mutationFn: () => updateBillingDetailServicesAPI(billingDetail.billing_detail_id, services, covered),
    onSuccess: (result) => {
      if (result.pdf_state === "outdated") {
        // V6: an issued invoice's PDF still shows the old amounts.
        toast.warning("Änderungen gespeichert. Das PDF zeigt noch die alten Beträge.");
      } else {
        toast.success("Änderungen gespeichert.");
      }
      refresh();
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Die Änderungen konnten nicht gespeichert werden."),
  });

  const generateMutation = useMutation({
    mutationFn: async () => {
      if (!readOnly && dirty) await updateBillingDetailServicesAPI(billingDetail.billing_detail_id, services, covered);
      return regenerateBillingPdfAPI(billingDetail.billing_detail_id);
    },
    onSuccess: (result) => {
      const number = result.invoice_number ?? invoiceNumber;
      const again = pdfState === "current" || pdfState === "outdated";
      toast.success(number ? `PDF für Rechnung ${number} ${again ? "neu " : ""}erstellt.` : "PDF erstellt.");
      refresh();
    },
    onError: (e) => {
      toast.error(e instanceof Error ? e.message : "Das PDF konnte nicht erstellt werden.");
      // A save that went through before the PDF failed must show up too.
      refresh();
    },
  });

  const viewMutation = useMutation({
    mutationFn: () => viewBillingPdfAPI(billingDetail.billing_detail_id, invoiceNumber),
    onSuccess: () => {
      toast.success(invoiceNumber ? `Rechnung ${invoiceNumber} heruntergeladen.` : "Rechnung heruntergeladen.");
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Das PDF konnte nicht heruntergeladen werden."),
  });

  const updateService = (index: number, patch: Partial<ServiceItem>) => {
    setServices((prev) =>
      prev.map((s, i) => {
        if (i !== index) return s;
        const updated = { ...s, ...patch };
        updated.line_total = Math.round(updated.quantity_value * updated.unit_price * 100) / 100;
        return updated;
      })
    );
  };

  const removeService = (index: number) => {
    setServices((prev) => prev.filter((_, i) => i !== index));
  };

  const busy = saveMutation.isPending || generateMutation.isPending;

  if (isLoading) {
    return (
      <div className="flex items-center justify-center gap-2 bg-surface-subtle py-5 text-table text-text-secondary" role="status">
        <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
        Leistungen werden geladen…
      </div>
    );
  }

  // No number yet: creating the PDF would issue the invoice, which only step 4 does (behind its confirmation).
  const pdfAction = panelPdfAction({ invoice_number: invoiceNumber, pdf_state: pdfState, locked });
  const generateLabel = pdfAction === "recreate" ? "PDF neu erstellen" : "PDF erstellen";
  const generateIcon = generateMutation.isPending ? (
    <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden="true" />
  ) : pdfAction === "recreate" ? (
    <RefreshCw strokeWidth={1.75} aria-hidden="true" />
  ) : (
    <FileText strokeWidth={1.75} aria-hidden="true" />
  );

  return (
    <div className="flex flex-col gap-4 border-t border-border bg-surface-subtle p-5">
      {locked && (
        <Alert>
          <Lock strokeWidth={1.75} aria-hidden="true" />
          <AlertDescription>{lockedNote(billingDetail.billing_status)}</AlertDescription>
        </Alert>
      )}

      {!locked && pdfState === "outdated" && (
        <Alert variant="warning">
          <TriangleAlert strokeWidth={1.75} aria-hidden="true" />
          <AlertTitle>Das PDF zeigt noch die alten Beträge.</AlertTitle>
          <AlertDescription className="flex flex-col items-start gap-3">
            <span>
              Erstellen Sie das PDF neu, bevor Sie die Rechnung versenden. Die Rechnungsnummer {invoiceNumber} bleibt.
            </span>
            <Button onClick={() => generateMutation.mutate()} disabled={busy || !canSubmit}>
              {generateIcon}
              PDF neu erstellen
            </Button>
          </AlertDescription>
        </Alert>
      )}

      <p className="text-title font-semibold text-text-primary">Leistungen ({services.length})</p>

      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Beschreibung</TableHead>
            <TableHead>Menge</TableHead>
            <TableHead className="text-right">Einzelpreis</TableHead>
            <TableHead className="text-right">Gesamt</TableHead>
            <TableHead className="text-right">Aktion</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {services.length === 0 ? (
            <TableRow>
              <TableCell colSpan={5} className="text-center text-text-secondary">
                Keine Leistungen vorhanden.
              </TableCell>
            </TableRow>
          ) : (
            services.map((service, index) => (
              <TableRow key={index}>
                <TableCell>
                  <Input
                    disabled={readOnly}
                    value={service.service_description}
                    onChange={(e) => updateService(index, { service_description: e.target.value })}
                    className="h-8"
                  />
                </TableCell>
                <TableCell>
                  <Input
                    disabled={readOnly}
                    type="number"
                    min={0}
                    step={0.5}
                    value={service.quantity_value}
                    onChange={(e) => updateService(index, { quantity_value: Math.max(0, Number(e.target.value)) })}
                    className="h-8 w-24"
                  />
                </TableCell>
                <TableCell className="text-right tabular-nums">{euro.format(service.unit_price)}</TableCell>
                <TableCell className="text-right tabular-nums">{euro.format(service.line_total)}</TableCell>
                <TableCell className="text-right">
                  <Button size="icon" variant="ghost" onClick={() => removeService(index)} disabled={readOnly} aria-label="Leistung entfernen" title="Leistung entfernen">
                    <Trash2 className="size-4" strokeWidth={1.75} aria-hidden="true" />
                  </Button>
                </TableCell>
              </TableRow>
            ))
          )}
        </TableBody>
      </Table>

      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-6">
          <div className="flex items-center gap-2">
            <Label htmlFor={`sum-covered-${billingDetail.billing_detail_id}`} className="whitespace-nowrap">
              Abgedeckter Betrag
            </Label>
            <MoneyInput
              id={`sum-covered-${billingDetail.billing_detail_id}`}
              disabled={readOnly || billingDetail.event_type === "Entleistung"}
              aria-invalid={!!sumCoveredError}
              aria-describedby={sumCoveredError ? `sum-covered-error-${billingDetail.billing_detail_id}` : undefined}
              value={sumCovered}
              onValueChange={setSumCovered}
              className="h-8 w-36 text-right tabular-nums"
            />
          </div>
          <p className="text-table font-medium text-text-primary tabular-nums">Leistungssumme: {euro.format(newTotal)}</p>
          {isSgbXI && (
            <p className="text-table text-text-secondary tabular-nums">Investitionskosten (6 %): {euro.format(investment)}</p>
          )}
          {packet > 0 && (
            <p className="text-table text-text-secondary tabular-nums">Leistungspaket: {euro.format(packet)}</p>
          )}
          <p className="text-table font-semibold text-text-primary tabular-nums">
            Rechnungsbetrag: {euro.format(patientPays)}
            {dirty && <span className="ml-1 font-normal text-text-secondary">(nach dem Speichern)</span>}
          </p>
        </div>
        {sumCoveredError && (
          <p id={`sum-covered-error-${billingDetail.billing_detail_id}`} className="text-table text-danger-foreground">
            {sumCoveredError}
          </p>
        )}
      </div>

      <div className="flex flex-wrap gap-2">
        <Button
          variant="outline"
          onClick={() => viewMutation.mutate()}
          // An outdated PDF still exists, but it shows the old amounts: recreate it first.
          disabled={busy || viewMutation.isPending || pdfState !== "current"}
        >
          {viewMutation.isPending ? <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> : <Download strokeWidth={1.75} aria-hidden="true" />}
          PDF herunterladen
        </Button>
        {pdfAction !== null && pdfState !== "outdated" && (
          <Button variant="outline" onClick={() => generateMutation.mutate()} disabled={busy || !canSubmit}>
            {generateIcon}
            {generateLabel}
          </Button>
        )}
        {pdfAction === null && !invoiceNumber && issueHref && (
          <Link href={issueHref} className={buttonVariants({ variant: "outline" })}>
            Wird in „Monat abschließen“ ausgestellt
            <ArrowRight strokeWidth={1.75} aria-hidden="true" />
          </Link>
        )}
        {!readOnly && (
          <Button onClick={() => saveMutation.mutate()} disabled={busy || !canSubmit || !dirty}>
            {saveMutation.isPending ? <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> : <Save strokeWidth={1.75} aria-hidden="true" />}
            Speichern
          </Button>
        )}
      </div>
    </div>
  );
}
