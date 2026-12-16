"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";

import { billingMonthLabel, billingMonthOptions, compareBillingMonths, shiftBillingMonth } from "@/lib/billing-month";
import { cn } from "@/lib/utils";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

const stepButton =
  "flex size-7 items-center justify-center rounded-md text-text-secondary transition-colors duration-150 hover:bg-surface-hover hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-1 focus-visible:ring-offset-surface disabled:pointer-events-none disabled:opacity-40 motion-reduce:transition-none";

/**
 * Small pill in the page header: previous month, month select, next month.
 * Offers the last 24 months up to the current calendar month (never a future
 * month). Months with an import carry the text "importiert".
 */
export function MonthSwitcher({
  month,
  monthsWithImport,
  onChange,
  className,
}: {
  month: string;
  monthsWithImport?: string[];
  onChange: (month: string) => void;
  className?: string;
}) {
  const options = billingMonthOptions();
  // A deep link to an older month stays selectable.
  if (!options.includes(month)) options.push(month);
  const newest = options[0];
  const oldest = options.reduce((a, b) => (compareBillingMonths(a, b) < 0 ? a : b));
  const items = Object.fromEntries(options.map((m) => [m, billingMonthLabel(m)]));
  const imported = new Set(monthsWithImport ?? []);

  return (
    <div
      role="group"
      aria-label="Abrechnungsmonat"
      className={cn("inline-flex h-11 items-center gap-0.5 rounded-lg border border-border-default bg-surface px-1", className)}
    >
      <button
        type="button"
        className={stepButton}
        aria-label="Vorheriger Monat"
        disabled={month === oldest}
        onClick={() => onChange(shiftBillingMonth(month, -1))}
      >
        <ChevronLeft className="size-4" strokeWidth={1.75} aria-hidden="true" />
      </button>
      <Select items={items} value={month} onValueChange={(value) => value && onChange(value)}>
        <SelectTrigger
          aria-label="Abrechnungsmonat wählen"
          className="h-9 justify-center gap-1.5 border-0 px-2 text-table font-semibold text-text-primary hover:bg-surface-hover focus-visible:ring-offset-1 focus-visible:ring-offset-surface"
        >
          <SelectValue className="flex-none tabular-nums" />
        </SelectTrigger>
        <SelectContent alignItemWithTrigger={false} align="end" className="max-h-80 min-w-56">
          {options.map((m) => (
            <SelectItem key={m} value={m} className="py-1.5 pr-8 pl-2 text-table">
              <span>{items[m]}</span>
              {imported.has(m) && <span className="ml-auto pl-4 text-caption text-text-secondary">importiert</span>}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <button
        type="button"
        className={stepButton}
        aria-label="Nächster Monat"
        disabled={month === newest}
        onClick={() => onChange(shiftBillingMonth(month, 1))}
      >
        <ChevronRight className="size-4" strokeWidth={1.75} aria-hidden="true" />
      </button>
    </div>
  );
}
