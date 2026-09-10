"use client";

import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Loader2 } from "lucide-react";
import { getBillingSummaryAPI } from "@/lib/api";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { YearChips, getYearsFromData, filterDataByYear } from "./year-chips";
import { AnalyticsTooltip } from "./analytics-tooltip";
import { CHART_AXIS_TICK, CHART_COLORS, CHART_CURSOR_FILL, CHART_GRID_STROKE } from "./chart-theme";

export function BillingSummaryPanel() {
  const [selectedYear, setSelectedYear] = useState<string | null>(null);

  const { data, isLoading, isError, refetch } = useQuery({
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

  if (isError) {
    return (
      <Alert variant="destructive">
        <AlertDescription>
          Abrechnungsdaten konnten nicht geladen werden. Bitte prüfen Sie die Verbindung zum Server.
          <button type="button" className="mt-2 underline" onClick={() => void refetch()}>
            Erneut versuchen
          </button>
        </AlertDescription>
      </Alert>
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
        <h3 className="mb-2 text-sm font-semibold text-foreground">
          Gesamtbetrag (€) – Aufgeschlüsselt nach Leistungsart
        </h3>
        <ResponsiveContainer width="100%" height={480}>
          <BarChart data={filtered} margin={{ top: 20, right: 24, left: 16, bottom: 60 }}>
            <CartesianGrid strokeDasharray="4 4" stroke={CHART_GRID_STROKE} vertical={false} />
            <XAxis
              dataKey="month"
              angle={-45}
              textAnchor="end"
              height={90}
              tick={CHART_AXIS_TICK}
              axisLine={{ stroke: CHART_GRID_STROKE }}
              tickLine={false}
            />
            <YAxis
              domain={[0, "auto"]}
              tick={CHART_AXIS_TICK}
              axisLine={false}
              tickLine={false}
              width={56}
              label={{
                value: "Betrag (€)",
                angle: -90,
                position: "insideLeft",
                fill: "#667572",
                fontSize: 12,
              }}
            />
            <Tooltip content={AnalyticsTooltip} cursor={{ fill: CHART_CURSOR_FILL }} />
            <Legend wrapperStyle={{ paddingBottom: 16, color: "#667572", fontSize: 12 }} verticalAlign="top" height={36} />
            <Bar dataKey="SGBXI" stackId="a" fill={CHART_COLORS.blue} name="SGB XI" />
            <Bar dataKey="SGB V" stackId="a" fill={CHART_COLORS.green} name="SGB V" />
            <Bar dataKey="Verhinderungspflege" stackId="a" fill={CHART_COLORS.purple} name="Verhinderungspflege" />
            <Bar dataKey="Beratungsbesuche" stackId="a" fill={CHART_COLORS.red} name="Beratungsbesuche" />
            <Bar
              dataKey="Entleistung"
              stackId="a"
              fill={CHART_COLORS.orange}
              name="Entleistung"
              radius={[6, 6, 0, 0]}
            />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
