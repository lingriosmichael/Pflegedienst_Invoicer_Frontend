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
      setSumCovered(billingDetail.sum_covered || 0);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);

  const newTotal = useMemo(() => services.reduce((sum, s) => sum + (s.line_total || 0), 0), [services]);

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
      await updateBillingDetailServicesAPI(billingDetail.billing_detail_id, services, sumCovered);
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
        updated.line_total = updated.quantity_value * updated.unit_price;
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
    <div className="flex flex-col gap-4 bg-muted/30 p-4">
      <p className="text-sm font-semibold">Services ({services.length})</p>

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
                    value={service.service_description}
                    onChange={(e) => updateService(index, { service_description: e.target.value })}
                    className="h-8"
                  />
                </TableCell>
                <TableCell>
                  <Input
                    type="number"
                    min={0}
                    step={0.5}
                    value={service.quantity_value}
                    onChange={(e) => updateService(index, { quantity_value: Number(e.target.value) })}
                    className="h-8 w-24"
                  />
                </TableCell>
                <TableCell>€{service.unit_price.toFixed(2)}</TableCell>
                <TableCell>€{service.line_total.toFixed(2)}</TableCell>
                <TableCell className="text-right">
                  <Button size="icon-sm" variant="ghost" onClick={() => removeService(index)} title="Löschen">
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </TableCell>
              </TableRow>
            ))
          )}
        </TableBody>
      </Table>

      <div className="flex flex-wrap items-center gap-6">
        <div className="flex items-center gap-2">
          <Label htmlFor="sum-covered" className="whitespace-nowrap">
            Abgedeckter Betrag (€)
          </Label>
          <Input
            id="sum-covered"
            type="number"
            min={0}
            step={0.01}
            value={sumCovered}
            onChange={(e) => setSumCovered(Number(e.target.value))}
            className="h-8 w-32"
          />
        </div>
        <p className="text-sm font-medium">Leistungssumme: €{newTotal.toFixed(2)}</p>
      </div>

      <div className="flex flex-wrap gap-2">
        <Button size="sm" onClick={() => saveMutation.mutate()} disabled={busy}>
          {saveMutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
          Speichern
        </Button>
        <Button size="sm" variant="secondary" onClick={() => generateMutation.mutate()} disabled={busy}>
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
          Ansehen
        </Button>
      </div>
    </div>
  );
}
