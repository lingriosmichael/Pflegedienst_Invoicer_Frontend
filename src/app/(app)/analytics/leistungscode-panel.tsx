"use client";

import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { getSgbxiLeistungscodesAPI, LeistungscodeRow } from "@/lib/api";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { YearChips } from "./year-chips";

const MONTH_KEYS = ["01", "02", "03", "04", "05", "06", "07", "08", "09", "10", "11", "12"];

function LeistungscodeTable({ rows, emptyMessage }: { rows: LeistungscodeRow[]; emptyMessage: string }) {
  const total = rows.reduce((sum, row) => sum + row.quantity, 0);

  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Leistungscode</TableHead>
          <TableHead>Bezeichnung</TableHead>
          <TableHead className="text-right">Anzahl</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.length === 0 ? (
          <TableRow>
            <TableCell colSpan={3} className="text-center text-muted-foreground">
              {emptyMessage}
            </TableCell>
          </TableRow>
        ) : (
          rows.map((row) => (
            <TableRow key={row.service_code}>
              <TableCell className="font-medium">{row.service_code}</TableCell>
              <TableCell className="whitespace-normal">{row.service_description || "—"}</TableCell>
              <TableCell className="text-right">{row.quantity.toLocaleString("de-DE")}</TableCell>
            </TableRow>
          ))
        )}
      </TableBody>
      {rows.length > 0 && (
        <TableFooter>
          <TableRow className="hover:bg-transparent">
            <TableCell colSpan={2} className="font-semibold text-foreground">
              Gesamt
            </TableCell>
            <TableCell className="text-right font-semibold text-foreground">
              {total.toLocaleString("de-DE")}
            </TableCell>
          </TableRow>
        </TableFooter>
      )}
    </Table>
  );
}

export function LeistungscodePanel() {
  const { data, isLoading } = useQuery({
    queryKey: ["analytics", "sgbxi-leistungscodes"],
    queryFn: () => getSgbxiLeistungscodesAPI().then((r) => r.data || {}),
  });

  const years = useMemo(() => Object.keys(data || {}).sort().reverse(), [data]);
  const [selectedYear, setSelectedYear] = useState<string | null>(null);
  const [selectedMonth, setSelectedMonth] = useState<string>("total");

  useEffect(() => {
    if (!selectedYear && years.length > 0) {
      setSelectedYear(years[0]);
    }
  }, [years, selectedYear]);

  if (isLoading) {
    return (
      <div className="flex justify-center py-8">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (!data || years.length === 0) {
    return (
      <Alert>
        <AlertDescription>Keine SGB XI-Abrechnungsdaten verfügbar</AlertDescription>
      </Alert>
    );
  }

  const yearData = selectedYear ? data[selectedYear] : undefined;

  return (
    <div className="flex flex-col gap-6">
      <YearChips
        years={years}
        selected={selectedYear}
        onSelect={(year) => {
          setSelectedYear(year);
          setSelectedMonth("total");
        }}
      />

      {yearData && (
        <>
          <Tabs value={selectedMonth} onValueChange={setSelectedMonth}>
            <TabsList variant="pill" className="w-full justify-start">
              {MONTH_KEYS.map((month) => (
                <TabsTrigger key={month} value={month}>
                  {yearData.months[month]?.label}
                </TabsTrigger>
              ))}
              <TabsTrigger value="total">Jahressumme</TabsTrigger>
            </TabsList>
          </Tabs>

          <div>
            <h3 className="mb-2 text-sm font-semibold text-foreground">
              {selectedMonth === "total"
                ? `Abgerechnete SGB XI Punkte – Gesamt ${selectedYear}`
                : `Abgerechnete SGB XI Punkte – ${yearData.months[selectedMonth]?.label} ${selectedYear}`}
            </h3>
            <LeistungscodeTable
              rows={selectedMonth === "total" ? yearData.total : yearData.months[selectedMonth]?.rows || []}
              emptyMessage="Keine abgerechneten SGB XI-Leistungen in diesem Zeitraum"
            />
          </div>
        </>
      )}
    </div>
  );
}
