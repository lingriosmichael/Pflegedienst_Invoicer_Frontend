"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";

import { billingMonthLabel, compareBillingMonths } from "@/lib/billing-month";
import { cn } from "@/lib/utils";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

const stepButton =
  "flex size-8 items-center justify-center rounded-md text-text-secondary transition-colors duration-150 hover:bg-surface-hover hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-1 focus-visible:ring-offset-surface disabled:pointer-events-none disabled:text-text-disabled motion-reduce:transition-none";

/**
 * The one month control of the app (review G5): `‹ November 2026 ⌄ ›`.
 * Used on Übersicht, Monat abschließen and Rechnungen. `options` are billing
 * months (MMYYYY); ‹ and › step to the next older and newer option.
 * `allOption` adds a first entry that is not a month ("Alle Monate"); while it
 * is selected, ‹ and › are off. `note` adds a short grey text to an option
 * ("importiert", "noch keine Datei").
 */
export function MonthSwitcher({
  month,
  options: given,
  onChange,
  note,
  allOption,
  disabled = false,
  className,
}: {
  month: string;
  options: string[];
  onChange: (month: string) => void;
  note?: (month: string) => string | null;
  allOption?: { value: string; label: string };
  disabled?: boolean;
  className?: string;
}) {
  const isAll = !!allOption && month === allOption.value;
  // A deep link to another month stays selectable. Newest first.
  const options = [...given];
  if (!isAll && !options.includes(month)) options.push(month);
  options.sort((a, b) => compareBillingMonths(b, a));
  const index = options.indexOf(month);
  const older = !isAll && index >= 0 ? options[index + 1] : undefined;
  const newer = !isAll && index > 0 ? options[index - 1] : undefined;
  const items: Record<string, string> = {
    ...(allOption ? { [allOption.value]: allOption.label } : {}),
    ...Object.fromEntries(options.map((m) => [m, billingMonthLabel(m)])),
  };

  return (
    <div
      role="group"
      aria-label="Abrechnungsmonat"
      className={cn(
        "inline-flex h-10 items-center gap-0.5 rounded-lg border border-border-default bg-surface px-1",
        disabled && "opacity-60",
        className
      )}
    >
      <button
        type="button"
        className={stepButton}
        aria-label="Vorheriger Monat"
        disabled={disabled || !older}
        onClick={() => older && onChange(older)}
      >
        <ChevronLeft className="size-4" strokeWidth={1.75} aria-hidden="true" />
      </button>
      <Select items={items} value={month} onValueChange={(value) => value && onChange(value)} disabled={disabled}>
        <SelectTrigger
          aria-label="Abrechnungsmonat wählen"
          className="h-8 min-w-0 flex-1 justify-center gap-1.5 border-0 px-2 text-table font-semibold text-text-primary shadow-none hover:bg-surface-hover focus-visible:ring-offset-1 focus-visible:ring-offset-surface"
        >
          <SelectValue className="flex-none tabular-nums" />
        </SelectTrigger>
        <SelectContent alignItemWithTrigger={false} align="center" className="max-h-80 min-w-56">
          {allOption && (
            <SelectItem value={allOption.value} className="py-1.5 pr-8 pl-2 text-table">
              {allOption.label}
            </SelectItem>
          )}
          {options.map((m) => {
            const text = note?.(m);
            return (
              <SelectItem key={m} value={m} className="py-1.5 pr-8 pl-2 text-table">
                <span>{items[m]}</span>
                {text && <span className="ml-auto pl-4 text-caption text-text-secondary">{text}</span>}
              </SelectItem>
            );
          })}
        </SelectContent>
      </Select>
      <button
        type="button"
        className={stepButton}
        aria-label="Nächster Monat"
        disabled={disabled || !newer}
        onClick={() => newer && onChange(newer)}
      >
        <ChevronRight className="size-4" strokeWidth={1.75} aria-hidden="true" />
      </button>
    </div>
  );
}
