"use client";

import type { TooltipContentProps } from "recharts";

const currency = new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR" });
const countFormat = new Intl.NumberFormat("de-DE");

/** Series that are counts, not money (W3: "1.204", never "1.204,00 €"). */
const COUNT_KEYS = new Set(["invoice_count"]);

export function AnalyticsTooltip({ active, payload, label }: TooltipContentProps) {
  if (!active || !payload || payload.length === 0) return null;

  return (
    <div className="rounded-lg border border-border-default bg-popover px-3 py-2 shadow-sm">
      {label != null && <p className="mb-1.5 text-xs font-medium text-text-secondary">{label}</p>}
      <div className="flex flex-col gap-1">
        {payload.map((entry, i) => (
          <div key={i} className="flex items-center gap-2 text-xs">
            <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: entry.color }} />
            <span className="text-text-secondary">{entry.name}:</span>
            <span className="font-semibold text-foreground">
              {typeof entry.value === "number"
                ? COUNT_KEYS.has(String(entry.dataKey))
                  ? countFormat.format(entry.value)
                  : currency.format(entry.value)
                : entry.value}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
