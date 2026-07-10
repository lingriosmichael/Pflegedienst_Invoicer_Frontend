"use client";

import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Loader2 } from "lucide-react";
import { getAnalyticsOverviewAPI, AnalyticsDomain } from "@/lib/api";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { YearChips, filterDataByYear } from "./year-chips";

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
      <div className="flex justify-center py-8">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (!data || data.length === 0) {
    return (
      <Alert>
        <AlertDescription>{emptyMessage}</AlertDescription>
      </Alert>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <YearChips years={years} selected={selectedYear} onSelect={onSelectYear} />

      {showRunningTotal && (
        <p className="text-sm font-semibold">
          Gesamtsumme bis Monatsende ({selectedYear || "alle Jahre"}): €{total.toFixed(2)}
        </p>
      )}

      <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
        <div>
          <h3 className="mb-2 text-sm font-semibold">{countLabel}</h3>
          <ResponsiveContainer width="100%" height={350}>
            <BarChart data={filtered} margin={{ top: 20, right: 40, left: 60, bottom: 50 }}>
              <CartesianGrid stroke="#e0e0e0" />
              <XAxis dataKey="month" angle={-45} textAnchor="end" height={80} />
              <YAxis label={{ value: "Anzahl", angle: -90, position: "insideLeft" }} />
              <Tooltip cursor={{ fill: "rgba(0,0,0,0.05)" }} />
              <Bar dataKey="invoice_count" fill="#1976d2" radius={[8, 8, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
        <div>
          <h3 className="mb-2 text-sm font-semibold">Gesamtbetrag (€)</h3>
          <ResponsiveContainer width="100%" height={350}>
            <BarChart data={filtered} margin={{ top: 20, right: 40, left: 60, bottom: 50 }}>
              <CartesianGrid stroke="#e0e0e0" />
              <XAxis dataKey="month" angle={-45} textAnchor="end" height={80} />
              <YAxis label={{ value: "Anzahl", angle: -90, position: "insideLeft" }} />
              <Tooltip
                cursor={{ fill: "rgba(0,0,0,0.05)" }}
                formatter={(value) => `€${Number(value).toFixed(2)}`}
              />
              <Bar dataKey="total_amount" fill="#d32f2f" radius={[8, 8, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
}
