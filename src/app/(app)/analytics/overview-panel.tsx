"use client";

import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Loader2 } from "lucide-react";
import { getAnalyticsOverviewAPI, AnalyticsDomain } from "@/lib/api";
import { EmptyState } from "@/components/ui/empty-state";
import { YearChips, filterDataByYear } from "./year-chips";
import { AnalyticsTooltip } from "./analytics-tooltip";
import { CHART_AXIS_TICK, CHART_COLORS, CHART_CURSOR_FILL, CHART_GRID_STROKE, CHART_TEXT } from "./chart-theme";

interface OverviewPanelProps {
  domain: AnalyticsDomain;
  emptyMessage: string;
  countLabel?: string;
  showRunningTotal?: boolean;
  years: string[];
  selectedYear: string | null;
  onSelectYear: (year: string) => void;
}

export function OverviewPanel({
  domain,
  emptyMessage,
  countLabel = "Anzahl Belege",
  showRunningTotal,
  years,
  selectedYear,
  onSelectYear,
}: OverviewPanelProps) {
  const { data, isLoading } = useQuery({
    queryKey: ["analytics", domain, "overview"],
    queryFn: () => getAnalyticsOverviewAPI(domain).then((r) => r.data || []),
  });

  const filtered = useMemo(() => filterDataByYear(data || [], selectedYear), [data, selectedYear]);
  const total = useMemo(() => filtered.reduce((sum, row) => sum + (Number(row.total_amount) || 0), 0), [filtered]);

  if (isLoading) {
    return (
      <div className="flex items-center justify-center gap-2 py-8 text-table text-text-secondary" role="status">
        <Loader2 className="size-5 animate-spin motion-reduce:animate-none" aria-hidden="true" />
        Wird geladen…
      </div>
    );
  }

  if (!data || data.length === 0) {
    return (
      <EmptyState title={emptyMessage} />
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <YearChips years={years} selected={selectedYear} onSelect={onSelectYear} />

      {showRunningTotal && (
        <p className="text-table font-semibold tabular-nums">
          Gesamtsumme bis Monatsende ({selectedYear || "alle Jahre"}):{" "}
          {total.toLocaleString("de-DE", { style: "currency", currency: "EUR" })}
        </p>
      )}

      <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
        <div>
          <h3 className="mb-2 text-title font-semibold text-text-primary">{countLabel}</h3>
          <ResponsiveContainer width="100%" height={350}>
            <BarChart data={filtered} margin={{ top: 20, right: 24, left: 8, bottom: 50 }}>
              <CartesianGrid strokeDasharray="4 4" stroke={CHART_GRID_STROKE} vertical={false} />
              <XAxis dataKey="month" angle={-45} textAnchor="end" height={80} tick={CHART_AXIS_TICK} axisLine={{ stroke: CHART_GRID_STROKE }} tickLine={false} />
              <YAxis tick={CHART_AXIS_TICK} axisLine={false} tickLine={false} label={{ value: "Anzahl", angle: -90, position: "insideLeft", fill: CHART_TEXT, fontSize: 12 }} />
              <Tooltip content={AnalyticsTooltip} cursor={{ fill: CHART_CURSOR_FILL }} />
              <Bar dataKey="invoice_count" name="Anzahl" fill={CHART_COLORS.single} radius={[6, 6, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
        <div>
          <h3 className="mb-2 text-title font-semibold text-text-primary">Gesamtbetrag (€)</h3>
          <ResponsiveContainer width="100%" height={350}>
            <BarChart data={filtered} margin={{ top: 20, right: 24, left: 8, bottom: 50 }}>
              <CartesianGrid strokeDasharray="4 4" stroke={CHART_GRID_STROKE} vertical={false} />
              <XAxis dataKey="month" angle={-45} textAnchor="end" height={80} tick={CHART_AXIS_TICK} axisLine={{ stroke: CHART_GRID_STROKE }} tickLine={false} />
              <YAxis tick={CHART_AXIS_TICK} axisLine={false} tickLine={false} label={{ value: "Betrag (€)", angle: -90, position: "insideLeft", fill: CHART_TEXT, fontSize: 12 }} />
              <Tooltip content={AnalyticsTooltip} cursor={{ fill: CHART_CURSOR_FILL }} />
              <Bar dataKey="total_amount" name="Betrag" fill={CHART_COLORS.single} radius={[6, 6, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
}
