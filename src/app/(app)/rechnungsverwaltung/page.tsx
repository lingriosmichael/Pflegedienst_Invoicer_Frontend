"use client";

import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { getBillingPatientsAPI, getPatientPendingBillingAPI, BillingPatient } from "@/lib/api";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { PageHeader } from "@/components/ui/page-header";
import { YearFilter } from "@/components/ui/year-filter";
import { PatientSelector } from "@/components/invoices/patient-selector";
import { BillingRow } from "./billing-row";

function getYearFromDate(dateStr: string): string | null {
  const parts = dateStr?.split(".");
  if (!parts || parts.length !== 3) return null;
  let year = parseInt(parts[2], 10);
  if (Number.isNaN(year)) return null;
  if (year < 100) year = year < 50 ? 2000 + year : 1900 + year;
  return String(year);
}

export default function RechnungsverwaltungPage() {
  const queryClient = useQueryClient();
  const [selectedPatient, setSelectedPatient] = useState<BillingPatient | null>(null);
  const [selectedYear, setSelectedYear] = useState<string | null>(null);

  const { data: patients, isLoading: loadingPatients } = useQuery({
    queryKey: ["billing-patients"],
    queryFn: () => getBillingPatientsAPI().then((r) => r.patients || []),
  });

  const {
    data: billingDetails,
    isLoading: loadingDetails,
  } = useQuery({
    queryKey: ["billing-details", selectedPatient?.id],
    queryFn: () => getPatientPendingBillingAPI(selectedPatient!.id).then((r) => r.billing_details || []),
    enabled: !!selectedPatient,
  });

  const availableYears = useMemo(() => {
    const years = new Set<string>();
    for (const bd of billingDetails || []) {
      const year = getYearFromDate(bd.period_end_date);
      if (year) years.add(year);
    }
    return Array.from(years).sort().reverse();
  }, [billingDetails]);

  const effectiveYear = selectedYear ?? availableYears[0] ?? null;

  const filtered = useMemo(() => {
    if (!billingDetails) return [];
    if (!effectiveYear) return billingDetails;
    return billingDetails.filter((bd) => getYearFromDate(bd.period_end_date) === effectiveYear);
  }, [billingDetails, effectiveYear]);

  const refreshDetails = () => {
    queryClient.invalidateQueries({ queryKey: ["billing-details", selectedPatient?.id] });
  };

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-6">
      <PageHeader title="Rechnungsverwaltung" />

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Patient auswählen</CardTitle>
        </CardHeader>
        <CardContent>
          <PatientSelector
            patients={patients || []}
            selected={selectedPatient}
            onSelect={(p) => {
              setSelectedPatient({ id: p.id, name: p.name, pending_count: 0 });
              setSelectedYear(null);
            }}
            onClear={() => setSelectedPatient(null)}
            disabled={loadingPatients}
            placeholder="Patient suchen..."
          />
        </CardContent>
      </Card>

      {!selectedPatient && !loadingPatients && patients && patients.length === 0 && (
        <Card>
          <CardContent className="py-8 text-center text-text-secondary">
            Keine Patienten mit ausstehenden Rechnungen gefunden
          </CardContent>
        </Card>
      )}

      {!selectedPatient && !loadingPatients && patients && patients.length > 0 && (
        <Card>
          <CardContent className="py-8 text-center text-text-secondary">
            Wählen Sie einen Patienten aus, um die ausstehenden Rechnungen zu sehen
          </CardContent>
        </Card>
      )}

      {selectedPatient && (
        <Card>
          <CardHeader className="flex flex-col gap-3">
            <CardTitle className="text-base">Rechnungen für {selectedPatient.name}</CardTitle>
            <YearFilter years={availableYears} selected={effectiveYear} onSelect={setSelectedYear} accent="orange" />
          </CardHeader>
          <CardContent className="overflow-x-auto">
            {loadingDetails ? (
              <div className="flex justify-center py-8">
                <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
              </div>
            ) : filtered.length === 0 ? (
              <p className="py-8 text-center text-muted-foreground">Keine Rechnungen gefunden</p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-8" />
                    <TableHead>Pflegezeitraum</TableHead>
                    <TableHead>Typ</TableHead>
                    <TableHead>Rechnungsnummer</TableHead>
                    <TableHead>Gesamtbetrag</TableHead>
                    <TableHead>Abgedeckt</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Erstellt</TableHead>
                    <TableHead>Versendet</TableHead>
                    <TableHead>Tage Offen</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filtered.map((bd) => (
                    <BillingRow key={bd.billing_detail_id} billingDetail={bd} onSaved={refreshDetails} />
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
