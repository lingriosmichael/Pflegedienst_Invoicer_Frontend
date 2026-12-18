"use client";

import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Loader2 } from "lucide-react";
import { getBillingSummaryAPI } from "@/lib/api";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { YearChips, getYearsFromData, filterDataByYear } from "./year-chips";
import { AnalyticsTooltip } from "./analytics-tooltip";
import { ChartLegend } from "./chart-legend";
import { CHART_AXIS_TICK, CHART_COLORS, CHART_CURSOR_FILL, CHART_GRID_STROKE } from "./chart-theme";
import { MonthDataTable } from "./month-data-table";
import { euroTick, type MonthColumn } from "@/lib/analytics-table";

const SUMMARY_COLUMNS: MonthColumn[] = [
  { key: "SGBXI", label: "SGB\u00a0XI", kind: "euro" },
  { key: "SGB V", label: "SGB\u00a0V", kind: "euro" },
  { key: "Verhinderungspflege", label: "Verhinderungspflege", kind: "euro" },
  { key: "Beratungsbesuche", label: "Beratungsbesuche", kind: "euro" },
  { key: "Entleistung", label: "Entlastungsleistung", kind: "euro" },
];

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
      <div className="flex items-center justify-center gap-2 py-8 text-table text-text-secondary" role="status">
        <Loader2 className="size-5 animate-spin motion-reduce:animate-none" aria-hidden="true" />
        Wird geladen…
      </div>
    );
  }

  if (isError) {
    return (
      <Alert variant="destructive">
        <AlertDescription className="flex flex-col items-start gap-3">
          Die Abrechnungsdaten konnten nicht geladen werden. Bitte prüfen Sie die Verbindung zum Server.
          <Button variant="outline" size="sm" onClick={() => void refetch()}>
            Erneut versuchen
          </Button>
        </AlertDescription>
      </Alert>
    );
  }

  if (!data || data.length === 0) {
    return (
      <EmptyState title="Noch keine Abrechnungsdaten vorhanden." />
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <YearChips years={years} selected={effectiveYear} onSelect={setSelectedYear} />

      <div>
        {/* W3: say whose money it is, in the label (no explaining text, QA M2). */}
        <h3 className="mb-2 text-title font-semibold text-text-primary">Summe der Leistungen nach Leistungsart (vor Abzug der Kasse)</h3>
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
              width={80}
              tickFormatter={euroTick}
            />
            <Tooltip content={AnalyticsTooltip} cursor={{ fill: CHART_CURSOR_FILL }} />
            <Legend content={ChartLegend} verticalAlign="top" align="left" itemSorter={null} />
            <Bar dataKey="SGBXI" stackId="a" fill={CHART_COLORS.sgbxi} name="SGB XI" />
            <Bar dataKey="SGB V" stackId="a" fill={CHART_COLORS.sgbv} name="SGB V" />
            <Bar dataKey="Verhinderungspflege" stackId="a" fill={CHART_COLORS.verhinderungspflege} name="Verhinderungspflege" />
            <Bar dataKey="Beratungsbesuche" stackId="a" fill={CHART_COLORS.beratungsbesuche} name="Beratungsbesuche" />
            <Bar
              dataKey="Entleistung"
              stackId="a"
              fill={CHART_COLORS.entlastung}
              name="Entlastungsleistung"
              radius={[6, 6, 0, 0]}
            />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <MonthDataTable rows={filtered} columns={SUMMARY_COLUMNS} topic="Abrechnungsübersicht" year={effectiveYear} />
    </div>
  );
}
