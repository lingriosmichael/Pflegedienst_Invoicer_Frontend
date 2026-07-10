"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, Loader2, Plus } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { API_BASE_URL } from "@/lib/config";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button, buttonVariants } from "@/components/ui/button";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

const PAGE_SIZE = 25;

interface BillableInvoice {
  care_event_id: string;
  patient_name: string;
  period_start_date: string;
  period_end_date: string;
  billing_status: string;
  amount_owed: number;
  sum_total: number;
}

async function fetchBillableInvoices(): Promise<BillableInvoice[]> {
  const response = await apiFetch(`${API_BASE_URL}/analytics/private-invoices`);
  if (!response.ok) throw new Error("Rechnungen konnten nicht geladen werden");
  const data = await response.json();
  return data.invoices || [];
}

export default function AbrechnungenPage() {
  const { data, isLoading, error } = useQuery({
    queryKey: ["private-invoices"],
    queryFn: fetchBillableInvoices,
  });
  const [page, setPage] = useState(0);

  const totalPages = data ? Math.max(1, Math.ceil(data.length / PAGE_SIZE)) : 1;
  const pageData = useMemo(() => {
    if (!data) return [];
    const start = page * PAGE_SIZE;
    return data.slice(start, start + PAGE_SIZE);
  }, [data, page]);

  return (
    <div className="flex flex-col gap-6">
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle>Privatrechnungen (KI)</CardTitle>
          <Link href="/abrechnungen/neu/upload" className={buttonVariants()}>
            <Plus className="mr-2 h-4 w-4" />
            Neue Abrechnung
          </Link>
        </CardHeader>
      </Card>

      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error instanceof Error ? error.message : "Fehler beim Laden der Rechnungen"}</AlertDescription>
        </Alert>
      )}

      {isLoading && (
        <div className="flex justify-center py-8">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
        </div>
      )}

      {!isLoading && data && data.length === 0 && (
        <Alert>
          <AlertDescription>Keine Rechnungen vorhanden.</AlertDescription>
        </Alert>
      )}

      {!isLoading && data && data.length > 0 && (
        <Card>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Patient</TableHead>
                  <TableHead>Zeitraum</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Gesamtbetrag</TableHead>
                  <TableHead className="text-right">Offen</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {pageData.map((invoice, index) => (
                  <TableRow key={`${invoice.care_event_id}-${page * PAGE_SIZE + index}`}>
                    <TableCell>{invoice.patient_name}</TableCell>
                    <TableCell>
                      {invoice.period_start_date} - {invoice.period_end_date}
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline">{invoice.billing_status || "-"}</Badge>
                    </TableCell>
                    <TableCell className="text-right">€{invoice.sum_total.toFixed(2)}</TableCell>
                    <TableCell className="text-right">€{invoice.amount_owed.toFixed(2)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>

            <div className="flex items-center justify-between pt-4">
              <p className="text-sm text-muted-foreground">
                {data.length} Rechnungen — Seite {page + 1} von {totalPages}
              </p>
              <div className="flex gap-2">
                <Button variant="outline" size="sm" onClick={() => setPage((p) => Math.max(0, p - 1))} disabled={page === 0}>
                  <ChevronLeft className="h-4 w-4" />
                  Zurück
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
                  disabled={page >= totalPages - 1}
                >
                  Weiter
                  <ChevronRight className="h-4 w-4" />
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
