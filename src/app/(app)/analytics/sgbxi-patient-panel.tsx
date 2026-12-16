"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Loader2, X } from "lucide-react";
import { getPatientHistogramAPI, AnalyticsPatient } from "@/lib/api";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { PatientCombobox } from "@/components/patient-combobox";
import { YearChips } from "./year-chips";
import { AnalyticsTooltip } from "./analytics-tooltip";
import { CHART_AXIS_TICK, CHART_COLORS, CHART_CURSOR_FILL, CHART_GRID_STROKE, CHART_TEXT } from "./chart-theme";

interface SgbxiPatientPanelProps {
  patients: AnalyticsPatient[];
  years: string[];
  selectedYear: string | null;
  onSelectYear: (year: string) => void;
}

function PatientHistogramCard({ patient }: { patient: AnalyticsPatient }) {
  const { data, isLoading } = useQuery({
    queryKey: ["analytics", "sgbxi", "histogram", patient.id],
    queryFn: () => getPatientHistogramAPI(patient.id).then((r) => r.chart_data?.data || []),
  });

  return (
    <Card>
      <CardContent className="pt-6">
        <h3 className="mb-2 text-title font-semibold text-text-primary">{patient.name}</h3>
        {isLoading || !data ? (
<div className="flex items-center justify-center gap-2 py-8 text-table text-text-secondary" role="status">
            <Loader2 className="size-5 animate-spin text-text-secondary motion-reduce:animate-none" aria-hidden="true" />
            Wird geladen…
          </div>
        ) : (
          <ResponsiveContainer width="100%" height={400}>
            <BarChart data={data} margin={{ top: 20, right: 24, left: 8, bottom: 20 }}>
              <CartesianGrid strokeDasharray="4 4" stroke={CHART_GRID_STROKE} vertical={false} />
              <XAxis dataKey="month" tick={CHART_AXIS_TICK} axisLine={{ stroke: CHART_GRID_STROKE }} tickLine={false} />
              <YAxis domain={[0, "auto"]} tick={CHART_AXIS_TICK} axisLine={false} tickLine={false} label={{ value: "Betrag (€)", angle: -90, position: "insideLeft", fill: CHART_TEXT, fontSize: 12 }} />
              <Tooltip content={AnalyticsTooltip} cursor={{ fill: CHART_CURSOR_FILL }} />
              <Legend wrapperStyle={{ color: CHART_TEXT, fontSize: 12 }} />
              <Bar dataKey="SGBXI" name="SGB XI" fill={CHART_COLORS.sgbxi} barSize={40} radius={[6, 6, 0, 0]} />
              <Bar dataKey="Entleistung" name="Entlastungsleistung" fill={CHART_COLORS.entlastung} barSize={40} radius={[6, 6, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        )}
      </CardContent>
    </Card>
  );
}

export function SgbxiPatientPanel({ patients, years, selectedYear, onSelectYear }: SgbxiPatientPanelProps) {
  const [selectedPatients, setSelectedPatients] = useState<AnalyticsPatient[]>([]);

  const addPatient = (patient: AnalyticsPatient) => {
    if (selectedPatients.some((p) => p.id === patient.id)) return;
    setSelectedPatients((prev) => [...prev, patient]);
  };

  const removePatient = (id: string) => {
    setSelectedPatients((prev) => prev.filter((p) => p.id !== id));
  };

  return (
    <div className="flex flex-col gap-4">
      <YearChips years={years} selected={selectedYear} onSelect={onSelectYear} />

      <PatientCombobox
        patients={patients}
        onSelect={addPatient}
        excludeIds={selectedPatients.map((p) => p.id)}
        placeholder="Patientennamen durchsuchen …"
      />

      {selectedPatients.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {selectedPatients.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => removePatient(p.id)}
              aria-label={`${p.name} abwählen`}
              className="inline-flex h-8 items-center gap-1 rounded-full border border-primary-border bg-primary-soft pr-2 pl-3 text-table font-medium text-primary hover:bg-primary/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background"
            >
              {p.name}
              <X className="size-4" strokeWidth={1.75} aria-hidden="true" />
            </button>
          ))}
        </div>
      )}

      {selectedPatients.length === 0 ? (
        <EmptyState title="Noch kein Patient ausgewählt." description="Wählen Sie oben einen oder mehrere Patienten." />
      ) : (
        <div className="flex flex-col gap-4">
          {selectedPatients.map((patient) => (
            <PatientHistogramCard key={patient.id} patient={patient} />
          ))}
        </div>
      )}
    </div>
  );
}
