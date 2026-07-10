"use client";

import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Loader2 } from "lucide-react";
import { getBillingSummaryAPI } from "@/lib/api";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { YearChips, getYearsFromData, filterDataByYear } from "./year-chips";

export function BillingSummaryPanel() {
  const [selectedYear, setSelectedYear] = useState<string | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ["analytics", "billing-summary"],
    queryFn: () => getBillingSummaryAPI().then((r) => r.data || []),
  });

  const years = useMemo(() => getYearsFromData(data || []), [data]);
  const effectiveYear = selectedYear ?? years[0] ?? null;
  const filtered = useMemo(() => filterDataByYear(data || [], effectiveYear), [data, effectiveYear]);

  if (isLoading) {
    return (
      <div className="flex justify-center py-8">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (!data || data.length === 0) {
    return (
      <Alert>
        <AlertDescription>Keine Abrechnungsdaten verfügbar</AlertDescription>
      </Alert>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <YearChips years={years} selected={effectiveYear} onSelect={setSelectedYear} />

      <div>
        <h3 className="mb-2 text-sm font-semibold">Gesamtbetrag (€) - Aufgeschlüsselt nach Leistungsart</h3>
        <ResponsiveContainer width="100%" height={550}>
          <BarChart data={filtered} margin={{ top: 50, right: 40, left: 60, bottom: 80 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#e0e0e0" />
            <XAxis dataKey="month" angle={-45} textAnchor="end" height={100} />
            <YAxis label={{ value: "Betrag (€)", angle: -90, position: "insideLeft", offset: -10 }} />
            <Tooltip
              formatter={(value) => `€${Number(value).toFixed(2)}`}
              cursor={{ fill: "rgba(0,0,0,0.05)" }}
              contentStyle={{ backgroundColor: "white", border: "1px solid #ccc", borderRadius: 8, padding: 8 }}
              wrapperStyle={{ outline: "none" }}
            />
            <Legend wrapperStyle={{ paddingTop: 20 }} verticalAlign="top" height={36} />
            <Bar dataKey="SGBXI" stackId="a" fill="#1976d2" name="SGB XI" />
            <Bar dataKey="SGB V" stackId="a" fill="#388e3c" name="SGB V" />
            <Bar dataKey="Verhinderungspflege" stackId="a" fill="#7b1fa2" name="Verhinderungspflege" />
            <Bar dataKey="Beratungsbesuche" stackId="a" fill="#c62828" name="Beratungsbesuche" />
            <Bar dataKey="Entleistung" stackId="a" fill="#f57c00" name="Entleistung" radius={[8, 8, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
