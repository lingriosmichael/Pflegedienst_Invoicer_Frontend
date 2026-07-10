"use client";

import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Loader2 } from "lucide-react";
import { getAnalyticsByPatientAPI, AnalyticsDomain, AnalyticsPatient } from "@/lib/api";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { PatientCombobox } from "@/components/patient-combobox";
import { YearChips, filterDataByYear } from "./year-chips";

interface SinglePatientPanelProps {
  domain: AnalyticsDomain;
  patients: AnalyticsPatient[];
  years: string[];
  selectedYear: string | null;
  onSelectYear: (year: string) => void;
  noPatientMessage: string;
  noDataMessage: string;
  showRunningTotal?: boolean;
}

export function SinglePatientPanel({
  domain,
  patients,
  years,
  selectedYear,
  onSelectYear,
  noPatientMessage,
  noDataMessage,
  showRunningTotal,
}: SinglePatientPanelProps) {
  const [selectedPatient, setSelectedPatient] = useState<AnalyticsPatient | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ["analytics", domain, "patient", selectedPatient?.id],
    queryFn: () => getAnalyticsByPatientAPI(domain, selectedPatient!.id).then((r) => r.data || []),
    enabled: !!selectedPatient,
  });

  const filtered = useMemo(() => filterDataByYear(data || [], selectedYear), [data, selectedYear]);
  const total = useMemo(() => filtered.reduce((sum, row) => sum + (Number(row.total_amount) || 0), 0), [filtered]);

  return (
    <div className="flex flex-col gap-4">
      <YearChips years={years} selected={selectedYear} onSelect={onSelectYear} />

      <PatientCombobox
        patients={patients}
        onSelect={(p) => setSelectedPatient(p)}
        placeholder="Patientennamen durchsuchen..."
      />

      {selectedPatient && (
        <div>
          <Badge onClick={() => setSelectedPatient(null)} className="cursor-pointer gap-1">
            {selectedPatient.name} ✕
          </Badge>
        </div>
      )}

      {!selectedPatient ? (
        <Alert>
          <AlertDescription>{noPatientMessage}</AlertDescription>
        </Alert>
      ) : isLoading ? (
        <div className="flex justify-center py-8">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
        </div>
      ) : data && data.length > 0 ? (
        <Card>
          <CardContent className="pt-6">
            <h3 className="mb-2 text-base font-semibold">{selectedPatient.name}</h3>
            {showRunningTotal && (
              <p className="mb-2 text-sm font-semibold">Gesamtsumme: €{total.toFixed(2)}</p>
            )}
            <ResponsiveContainer width="100%" height={400}>
              <BarChart data={filtered} margin={{ top: 20, right: 30, left: 0, bottom: 20 }}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="month" />
                <YAxis label={{ value: "Betrag (€)", angle: -90, position: "insideLeft" }} />
                <Tooltip formatter={(value) => [`€${Number(value).toFixed(2)}`, ""]} />
                <Bar dataKey="total_amount" fill="#d32f2f" radius={[8, 8, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      ) : (
        <Alert>
          <AlertDescription>{noDataMessage}</AlertDescription>
        </Alert>
      )}
    </div>
  );
}
