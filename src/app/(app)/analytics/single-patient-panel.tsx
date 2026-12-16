"use client";

import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Loader2, X } from "lucide-react";
import { getAnalyticsByPatientAPI, AnalyticsDomain, AnalyticsPatient } from "@/lib/api";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { PatientCombobox } from "@/components/patient-combobox";
import { YearChips, filterDataByYear } from "./year-chips";
import { AnalyticsTooltip } from "./analytics-tooltip";
import { CHART_AXIS_TICK, CHART_COLORS, CHART_CURSOR_FILL, CHART_GRID_STROKE, CHART_TEXT } from "./chart-theme";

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
        placeholder="Patientennamen durchsuchen …"
      />

      {selectedPatient && (
        <div>
          <button
            type="button"
            onClick={() => setSelectedPatient(null)}
            aria-label={`${selectedPatient.name} abwählen`}
            className="inline-flex h-8 items-center gap-1 rounded-full border border-primary-border bg-primary-soft pr-2 pl-3 text-table font-medium text-primary hover:bg-primary/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background"
          >
            {selectedPatient.name}
            <X className="size-4" strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>
      )}

      {!selectedPatient ? (
        <EmptyState title={noPatientMessage} />
      ) : isLoading ? (
<div className="flex items-center justify-center gap-2 py-8 text-table text-text-secondary" role="status">
            <Loader2 className="size-5 animate-spin text-text-secondary motion-reduce:animate-none" aria-hidden="true" />
            Wird geladen…
          </div>
      ) : data && data.length > 0 ? (
        <Card>
          <CardContent className="pt-6">
            <h3 className="mb-2 text-title font-semibold text-text-primary">{selectedPatient.name}</h3>
            {showRunningTotal && (
              <p className="mb-2 text-table font-semibold tabular-nums">Gesamtsumme: {total.toLocaleString("de-DE", { style: "currency", currency: "EUR" })}</p>
            )}
            <ResponsiveContainer width="100%" height={400}>
              <BarChart data={filtered} margin={{ top: 20, right: 24, left: 8, bottom: 20 }}>
                <CartesianGrid strokeDasharray="4 4" stroke={CHART_GRID_STROKE} vertical={false} />
                <XAxis dataKey="month" tick={CHART_AXIS_TICK} axisLine={{ stroke: CHART_GRID_STROKE }} tickLine={false} />
                <YAxis tick={CHART_AXIS_TICK} axisLine={false} tickLine={false} label={{ value: "Betrag (€)", angle: -90, position: "insideLeft", fill: CHART_TEXT, fontSize: 12 }} />
                <Tooltip content={AnalyticsTooltip} cursor={{ fill: CHART_CURSOR_FILL }} />
                <Bar dataKey="total_amount" name="Betrag" fill={CHART_COLORS.single} radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      ) : (
        <EmptyState title={noDataMessage} />
      )}
    </div>
  );
}
