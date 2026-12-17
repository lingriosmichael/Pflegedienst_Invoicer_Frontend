"use client";

import { ChevronDown, FileSpreadsheet } from "lucide-react";

import { saveBlob } from "@/lib/api";
import { cellValue, columnTotals, csvFileName, formatCell, monthCsv, type MonthColumn } from "@/lib/analytics-table";
import { toast } from "@/lib/toast";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";

/**
 * The numbers behind a chart (audit W3): a table under it, folded by default,
 * and "Als CSV herunterladen" for Excel. Sums and counts per month only.
 */
export function MonthDataTable<T extends { month: string }>({
  rows,
  columns,
  topic,
  year,
}: {
  rows: T[];
  columns: MonthColumn[];
  /** For the file name: "SGB V", "Abrechnungsübersicht". */
  topic: string;
  year: string | null;
}) {
  if (rows.length === 0) return null;
  const totals = columnTotals(rows, columns);

  const download = () => {
    const fileName = csvFileName(topic, year);
    saveBlob(new Blob([monthCsv(rows, columns)], { type: "text/csv;charset=utf-8" }), fileName);
    toast.success(`Tabelle heruntergeladen: ${fileName}`);
  };

  return (
    <details className="group rounded-lg border border-border-default">
      <summary className="flex cursor-pointer list-none items-center gap-2 rounded-lg px-4 py-3 text-table font-medium text-text-primary hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary [&::-webkit-details-marker]:hidden">
        <ChevronDown
          className="size-4 -rotate-90 text-text-secondary transition-transform duration-150 group-open:rotate-0 motion-reduce:transition-none"
          strokeWidth={1.75}
          aria-hidden="true"
        />
        Zahlen als Tabelle
      </summary>
      <div className="flex flex-col gap-3 border-t border-border-subtle px-4 py-3">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Monat</TableHead>
              {columns.map((column) => (
                <TableHead key={column.key} className="text-right">
                  {column.label}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row) => (
              <TableRow key={row.month}>
                <TableCell className="tabular-nums">{row.month}</TableCell>
                {columns.map((column) => (
                  <TableCell key={column.key} className="text-right tabular-nums">
                    {formatCell(cellValue(row, column.key), column.kind)}
                  </TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
          <TableFooter>
            <TableRow>
              <TableCell className="font-semibold text-text-primary">Summe</TableCell>
              {columns.map((column) => (
                <TableCell key={column.key} className="text-right font-semibold tabular-nums text-text-primary">
                  {formatCell(totals[column.key], column.kind)}
                </TableCell>
              ))}
            </TableRow>
          </TableFooter>
        </Table>
        <Button variant="outline" size="sm" className="w-fit" onClick={download}>
          <FileSpreadsheet strokeWidth={1.75} aria-hidden="true" />
          Als CSV herunterladen
        </Button>
      </div>
    </details>
  );
}
