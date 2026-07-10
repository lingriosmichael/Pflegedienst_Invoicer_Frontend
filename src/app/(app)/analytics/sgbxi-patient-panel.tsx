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
            <BarChart data={data} margin={{ top: 20, right: 30, left: 0, bottom: 20 }}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis dataKey="month" />
              <YAxis domain={[0, 3000]} label={{ value: "Betrag (€)", angle: -90, position: "insideLeft" }} />
              <Tooltip formatter={(value) => [`€${Number(value).toFixed(2)}`, ""]} />
              <Legend />
              <Bar dataKey="SGBXI" fill="#1976d2" barSize={40} />
              <Bar dataKey="Entleistung" fill="#d32f2f" barSize={40} />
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
