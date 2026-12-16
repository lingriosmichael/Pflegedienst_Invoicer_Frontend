"use client";

import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "@/lib/toast";
import { Loader2, Save, FileText, Eye, Trash2 } from "lucide-react";
import {
  BillingDetail,
  ServiceItem,
  getBillingDetailServicesAPI,
  updateBillingDetailServicesAPI,
  regenerateBillingPdfAPI,
  viewBillingPdfAPI,
} from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

const euro = new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR" });

export function ExpandedRow({
  billingDetail,
  onSaved,
}: {
  billingDetail: BillingDetail;
  onSaved: () => void;
}) {
  const queryClient = useQueryClient();
  const readOnly = ["sent", "paid"].includes(billingDetail.billing_status) || billingDetail.event_type === "ServicePacket";
  const [services, setServices] = useState<ServiceItem[]>([]);
  const [sumCovered, setSumCovered] = useState(billingDetail.sum_covered || 0);

  const { data, isLoading } = useQuery({
    queryKey: ["billing-detail-services", billingDetail.billing_detail_id],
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

  // Mirrors backend update_services: SGBXI adds 6% Investitionskosten, Entleistung is fully covered until RZH.
  const isSgbXI = billingDetail.event_type === "SGBXI";
  const isEntleistung = billingDetail.event_type === "Entleistung";
  const investment = isSgbXI ? Math.round(newTotal * 0.06 * 100) / 100 : 0;
  const amountOwed = isEntleistung
    ? 0
    : Math.round(Math.max(0, newTotal - sumCovered + investment) * 100) / 100;

  const sumCoveredError =
    sumCovered < 0
      ? "Abgedeckter Betrag darf nicht negativ sein."
      : sumCovered > newTotal
        ? "Abgedeckter Betrag darf die Leistungssumme nicht übersteigen."
        : null;
  const hasInvalidQuantity = services.some((s) => s.quantity_value < 0);
  const canSubmit = !sumCoveredError && !hasInvalidQuantity;

  const saveMutation = useMutation({
    mutationFn: () => updateBillingDetailServicesAPI(billingDetail.billing_detail_id, services, sumCovered),
    onSuccess: () => {
      toast.success("Änderungen gespeichert.");
      queryClient.invalidateQueries({ queryKey: ["billing-detail-services", billingDetail.billing_detail_id] });
      onSaved();
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Die Änderungen konnten nicht gespeichert werden."),
  });

  const generateMutation = useMutation({
    mutationFn: async () => {
      if (!readOnly) await updateBillingDetailServicesAPI(billingDetail.billing_detail_id, services, sumCovered);
      return regenerateBillingPdfAPI(billingDetail.billing_detail_id);
    },
    onSuccess: () => {
      toast.success("PDF erstellt.");
      onSaved();
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Das PDF konnte nicht erstellt werden."),
  });

  const viewMutation = useMutation({
    mutationFn: () => viewBillingPdfAPI(billingDetail.billing_detail_id),
    onError: (e) => toast.error(e instanceof Error ? e.message : "Das PDF konnte nicht geöffnet werden."),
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

  return (
    <div className="flex flex-col gap-4 border-t border-border bg-surface-subtle p-5">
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
            <Label htmlFor="sum-covered" className="whitespace-nowrap">
              Abgedeckter Betrag (€)
            </Label>
            <Input
              id="sum-covered"
              disabled={readOnly || billingDetail.event_type === "Entleistung"}
              type="number"
              min={0}
              max={newTotal}
              step={0.01}
              aria-invalid={!!sumCoveredError}
              value={sumCovered}
              onChange={(e) => setSumCovered(Number(e.target.value))}
              className="h-8 w-32"
            />
          </div>
          <p className="text-table font-medium text-text-primary tabular-nums">Leistungssumme: {euro.format(newTotal)}</p>
          {isSgbXI && (
            <p className="text-table text-text-secondary tabular-nums">Investitionskosten (6 %): {euro.format(investment)}</p>
          )}
          <p className="text-table font-semibold text-text-primary tabular-nums">Privatanteil: {euro.format(amountOwed)}</p>
        </div>
        {sumCoveredError && <p className="text-table text-danger-foreground">{sumCoveredError}</p>}
      </div>

      <div className="flex flex-wrap gap-2">
        <Button
          variant="outline"
          onClick={() => viewMutation.mutate()}
          disabled={busy || viewMutation.isPending || !billingDetail.invoice_number}
        >
          {viewMutation.isPending ? <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> : <Eye strokeWidth={1.75} aria-hidden="true" />}
          PDF herunterladen
        </Button>
        <Button variant="outline" onClick={() => generateMutation.mutate()} disabled={busy || !canSubmit}>
          {generateMutation.isPending ? (
            <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden="true" />
          ) : (
            <FileText strokeWidth={1.75} aria-hidden="true" />
          )}
          PDF erstellen
        </Button>
        <Button onClick={() => saveMutation.mutate()} disabled={busy || readOnly || !canSubmit}>
          {saveMutation.isPending ? <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> : <Save strokeWidth={1.75} aria-hidden="true" />}
          Speichern
        </Button>
      </div>
    </div>
  );
}
