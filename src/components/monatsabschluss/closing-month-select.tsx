"use client";

import { useId } from "react";

import { billingMonthLabel, closingMonthOptions, currentBillingMonth, defaultBillingMonth } from "@/lib/billing-month";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

const monthName = new Intl.DateTimeFormat("de-DE", { month: "long" });

function nameOf(month: string): string {
  return monthName.format(new Date(Number(month.slice(2)), Number(month.slice(0, 2)) - 1, 1));
}

/**
 * "Abrechnungsmonat" select (spec BR-1): the last 12 months up to last month,
 * never a text field. Months without an import carry "· noch keine Datei"
 * once the summary has said which months have one.
 */
export function ClosingMonthSelect({
  month,
  monthsWithImport,
  onChange,
  disabled = false,
}: {
  month: string;
  monthsWithImport?: string[] | null;
  onChange: (month: string) => void;
  disabled?: boolean;
}) {
  const labelId = useId();
  const helpId = useId();
  const options = closingMonthOptions();
  // A deep link to an older month stays selectable.
  if (!options.includes(month)) options.push(month);
  const items = Object.fromEntries(options.map((m) => [m, billingMonthLabel(m)]));
  const imported = monthsWithImport ? new Set(monthsWithImport) : null;

  return (
    <div className="flex flex-col gap-1.5">
      <span id={labelId} className="text-label font-medium text-text-primary">
        Abrechnungsmonat
      </span>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
        <Select items={items} value={month} onValueChange={(value) => value && onChange(value)} disabled={disabled}>
          <SelectTrigger
            aria-labelledby={labelId}
            aria-describedby={helpId}
            className="h-10 min-w-52 bg-surface font-semibold text-text-primary tabular-nums"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent alignItemWithTrigger={false} align="start" className="max-h-80 min-w-64">
            {options.map((m) => (
              <SelectItem key={m} value={m} className="py-1.5 pr-8 pl-2 text-table">
                <span className="w-28 shrink-0">{items[m]}</span>
                {imported && !imported.has(m) && (
                  <span className="text-caption text-text-secondary">· noch keine Datei</span>
                )}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <p id={helpId} className="text-label text-text-secondary">
          Im {nameOf(currentBillingMonth())} rechnen Sie in der Regel den {nameOf(defaultBillingMonth())} ab.
        </p>
      </div>
    </div>
  );
}
