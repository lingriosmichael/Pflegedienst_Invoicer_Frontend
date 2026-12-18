"use client";

import { useId } from "react";

import { cn } from "@/lib/utils";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

/**
 * A select that names what it picks inside the box: `Jahr  2026 ⌄`.
 * Same frame as the month switcher (review A1, A4): h-10, bordered, on surface.
 */
export function LabeledSelect({
  label,
  value,
  options,
  onChange,
  className,
  contentClassName,
}: {
  label: string;
  value: string;
  options: readonly { value: string; label: string }[];
  onChange: (value: string) => void;
  className?: string;
  contentClassName?: string;
}) {
  const labelId = useId();
  const items = Object.fromEntries(options.map((o) => [o.value, o.label]));
  return (
    <Select items={items} value={value} onValueChange={(next) => next && onChange(next as string)}>
      <SelectTrigger
        aria-labelledby={`${labelId} ${labelId}-value`}
        className={cn(
          "h-10 min-w-0 gap-2 rounded-lg border-border-default bg-surface pr-2.5 pl-3 text-table text-text-primary hover:bg-surface-hover",
          className
        )}
      >
        <span id={labelId} className="text-text-secondary">
          {label}
        </span>
        <SelectValue id={`${labelId}-value`} className="font-semibold tabular-nums" />
      </SelectTrigger>
      <SelectContent alignItemWithTrigger={false} align="start" className={cn("max-h-80 min-w-48", contentClassName)}>
        {options.map((o) => (
          <SelectItem key={o.value} value={o.value} className="py-1.5 pr-8 pl-2 text-table">
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
