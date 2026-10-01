"use client";

import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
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
      toast.success("Änderungen gespeichert");
      queryClient.invalidateQueries({ queryKey: ["billing-detail-services", billingDetail.billing_detail_id] });
      onSaved();
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Fehler beim Speichern"),
  });

  const generateMutation = useMutation({
    mutationFn: async () => {
      if (!readOnly) await updateBillingDetailServicesAPI(billingDetail.billing_detail_id, services, sumCovered);
      return regenerateBillingPdfAPI(billingDetail.billing_detail_id);
    },
    onSuccess: () => {
      toast.success("PDF erfolgreich generiert");
      onSaved();
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Fehler bei der PDF-Generierung"),
  });

  const viewMutation = useMutation({
    mutationFn: () => viewBillingPdfAPI(billingDetail.billing_detail_id),
    onError: (e) => toast.error(e instanceof Error ? e.message : "Fehler beim Öffnen"),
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
      <div className="flex justify-center py-4">
        <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4 border-t border-border bg-surface-elevated/60 px-4 py-4 sm:px-5">
      <p className="text-sm font-semibold text-foreground">Services ({services.length})</p>

      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Beschreibung</TableHead>
            <TableHead>Menge</TableHead>
            <TableHead>Einzelpreis</TableHead>
            <TableHead>Gesamt</TableHead>
            <TableHead className="text-right">Aktion</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {services.length === 0 ? (
            <TableRow>
              <TableCell colSpan={5} className="text-center text-muted-foreground">
                Keine Services vorhanden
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
                <TableCell>€{service.unit_price.toFixed(2)}</TableCell>
                <TableCell>€{service.line_total.toFixed(2)}</TableCell>
                <TableCell className="text-right">
                  <Button size="icon-sm" variant="ghost" onClick={() => removeService(index)} disabled={readOnly} title="Löschen">
                    <Trash2 className="h-4 w-4" />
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
          <p className="text-sm font-medium text-foreground">Leistungssumme: €{newTotal.toFixed(2)}</p>
          {isSgbXI && (
            <p className="text-sm text-muted-foreground">Investitionskosten (6%): €{investment.toFixed(2)}</p>
          )}
          <p className="text-sm font-semibold text-foreground">Privat offen: €{amountOwed.toFixed(2)}</p>
        </div>
        {sumCoveredError && <p className="text-sm text-destructive">{sumCoveredError}</p>}
      </div>

      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="gradient-orange" onClick={() => saveMutation.mutate()} disabled={busy || readOnly || !canSubmit}>
          {saveMutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
          Speichern
        </Button>
        <Button size="sm" variant="secondary" onClick={() => generateMutation.mutate()} disabled={busy || !canSubmit}>
          {generateMutation.isPending ? (
            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          ) : (
            <FileText className="mr-2 h-4 w-4" />
          )}
          Generieren
        </Button>
        <Button
          size="sm"
          variant="outline"
          onClick={() => viewMutation.mutate()}
          disabled={busy || viewMutation.isPending || !billingDetail.invoice_number}
        >
          {viewMutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Eye className="mr-2 h-4 w-4" />}
          PDF herunterladen
        </Button>
      </div>
    </div>
  );
}
