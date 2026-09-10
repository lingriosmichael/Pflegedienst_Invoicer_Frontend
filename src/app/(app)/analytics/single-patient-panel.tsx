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
import { AnalyticsTooltip } from "./analytics-tooltip";
import { CHART_COLORS, CHART_CURSOR_FILL, CHART_GRID_STROKE } from "./chart-theme";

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
              <BarChart data={filtered} margin={{ top: 20, right: 24, left: 8, bottom: 20 }}>
                <CartesianGrid strokeDasharray="4 4" stroke={CHART_GRID_STROKE} vertical={false} />
                <XAxis dataKey="month" tick={{ fill: "#667572", fontSize: 12 }} axisLine={{ stroke: CHART_GRID_STROKE }} tickLine={false} />
                <YAxis tick={{ fill: "#667572", fontSize: 12 }} axisLine={false} tickLine={false} label={{ value: "Betrag (€)", angle: -90, position: "insideLeft", fill: "#667572", fontSize: 12 }} />
                <Tooltip content={AnalyticsTooltip} cursor={{ fill: CHART_CURSOR_FILL }} />
                <Bar dataKey="total_amount" name="Betrag" fill={CHART_COLORS.orange} radius={[6, 6, 0, 0]} />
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
