"use client";

import { createContext, useContext } from "react";
import { createPortal } from "react-dom";
import { YearFilter } from "@/components/ui/year-filter";

interface YearChipsProps {
  years: string[];
  selected: string | null;
  onSelect: (year: string) => void;
}

export function getYearsFromData(data: { month: string }[]): string[] {
  const years = new Set<string>();
  for (const item of data) {
    if (item.month?.includes("/")) {
      years.add(item.month.split("/")[1]);
    }
  }
  return Array.from(years).sort().reverse();
}

export function filterDataByYear<T extends { month: string }>(data: T[], year: string | null): T[] {
  if (!year) return data;
  return data.filter((item) => item.month?.split("/")[1] === year);
}

/**
 * The page's filter row. Each panel knows its own years, but the year select
 * sits in the page row next to "Leistungsart" (review A1), so panels render it
 * into this element.
 */
export const AnalyticsToolbarSlot = createContext<HTMLElement | null>(null);

export function YearChips({ years, selected, onSelect }: YearChipsProps) {
  const slot = useContext(AnalyticsToolbarSlot);
  const select = <YearFilter years={years} selected={selected} onSelect={onSelect} />;
  return slot ? createPortal(select, slot) : select;
}
