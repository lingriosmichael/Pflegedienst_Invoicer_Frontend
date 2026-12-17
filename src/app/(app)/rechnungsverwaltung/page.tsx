"use client";

import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ReceiptText, Search } from "lucide-react";
import { getBillingPatientsAPI, getPatientPendingBillingAPI, BillingPatient } from "@/lib/api";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { PageHeader } from "@/components/ui/page-header";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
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
    <div className="flex flex-col gap-8">
      <PageHeader
        title="Rechnungsverwaltung"
        description="Rechnungen eines Patienten prüfen, Leistungen korrigieren und PDFs erstellen."
      />

      <Card>
        <CardHeader>
          <CardTitle>Patient auswählen</CardTitle>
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
            placeholder="Patient suchen …"
          />
        </CardContent>
      </Card>

      {!selectedPatient && !loadingPatients && patients && patients.length === 0 && (
        <EmptyState icon={ReceiptText} title="Keine Patienten mit offenen Rechnungen." />
      )}

      {!selectedPatient && !loadingPatients && patients && patients.length > 0 && (
        <EmptyState
          icon={Search}
          title="Noch kein Patient ausgewählt."
          description="Wählen Sie oben einen Patienten, um seine offenen Rechnungen zu sehen."
        />
      )}

      {selectedPatient && (
        <Card>
          <CardHeader className="flex flex-col gap-3">
            <CardTitle>Rechnungen für {selectedPatient.name}</CardTitle>
            <YearFilter years={availableYears} selected={effectiveYear} onSelect={setSelectedYear} />
          </CardHeader>
          <CardContent className="overflow-x-auto">
            {loadingDetails ? (
              <div className="flex flex-col gap-2 py-2" role="status" aria-label="Rechnungen werden geladen">
                {Array.from({ length: 5 }).map((_, i) => (
                  <Skeleton key={i} className="h-10 w-full" />
                ))}
              </div>
            ) : filtered.length === 0 ? (
              <EmptyState variant="inline" icon={ReceiptText} title="Keine Rechnungen gefunden." />
            ) : (
              // Dense table: it spans the full card width (brand-to-code: panel padding 0 for
              // dense tables). @container lets the expanded row size itself to the visible
              // width (100cqw), so its buttons stay in view if the table scrolls sideways.
              <Table containerClassName="@container -mx-5 w-auto">
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-8 pr-0 pl-4"><span className="sr-only">Details</span></TableHead>
                    <TableHead className="px-2">Leistungszeitraum</TableHead>
                    <TableHead className="px-2">Typ</TableHead>
                    <TableHead className="px-2" title="Rechnungsnummer" aria-label="Rechnungsnummer">Nr.</TableHead>
                    <TableHead className="px-2 text-right" title="Gesamtbetrag">Gesamt</TableHead>
                    <TableHead className="px-2 text-right">Abgedeckt</TableHead>
                    <TableHead className="px-2 text-right" title="Privatanteil inkl. Leistungspaket, wie auf dem PDF">Rechnungsbetrag</TableHead>
                    <TableHead className="px-2">Status</TableHead>
                    <TableHead className="px-2 text-right">Erstellt</TableHead>
                    <TableHead className="pr-4 pl-2 text-right">Versendet</TableHead>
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
