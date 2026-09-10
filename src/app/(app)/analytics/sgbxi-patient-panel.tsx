"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Loader2 } from "lucide-react";
import { getPatientHistogramAPI, AnalyticsPatient } from "@/lib/api";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { PatientCombobox } from "@/components/patient-combobox";
import { YearChips } from "./year-chips";
import { AnalyticsTooltip } from "./analytics-tooltip";
import { CHART_COLORS, CHART_CURSOR_FILL, CHART_GRID_STROKE } from "./chart-theme";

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
        <h3 className="mb-2 text-base font-semibold">{patient.name}</h3>
        {isLoading || !data ? (
          <div className="flex justify-center py-8">
            <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
          </div>
        ) : (
          <ResponsiveContainer width="100%" height={400}>
            <BarChart data={data} margin={{ top: 20, right: 24, left: 8, bottom: 20 }}>
              <CartesianGrid strokeDasharray="4 4" stroke={CHART_GRID_STROKE} vertical={false} />
              <XAxis dataKey="month" tick={{ fill: "#667572", fontSize: 12 }} axisLine={{ stroke: CHART_GRID_STROKE }} tickLine={false} />
              <YAxis domain={[0, "auto"]} tick={{ fill: "#667572", fontSize: 12 }} axisLine={false} tickLine={false} label={{ value: "Betrag (€)", angle: -90, position: "insideLeft", fill: "#667572", fontSize: 12 }} />
              <Tooltip content={AnalyticsTooltip} cursor={{ fill: CHART_CURSOR_FILL }} />
              <Legend wrapperStyle={{ color: "#667572", fontSize: 12 }} />
              <Bar dataKey="SGBXI" name="SGB XI" fill={CHART_COLORS.blue} barSize={40} radius={[6, 6, 0, 0]} />
              <Bar dataKey="Entleistung" name="Entleistung" fill={CHART_COLORS.orange} barSize={40} radius={[6, 6, 0, 0]} />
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
        placeholder="Patientennamen durchsuchen..."
      />

      {selectedPatients.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {selectedPatients.map((p) => (
            <Badge key={p.id} onClick={() => removePatient(p.id)} className="cursor-pointer gap-1">
              {p.name} ✕
            </Badge>
          ))}
        </div>
      )}

      {selectedPatients.length === 0 ? (
        <Alert>
          <AlertDescription>Wählen Sie einen Patienten aus, um Rechnungsstatistiken anzuzeigen</AlertDescription>
        </Alert>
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
