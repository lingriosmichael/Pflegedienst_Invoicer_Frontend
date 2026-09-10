"use client";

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

export function YearChips({ years, selected, onSelect }: YearChipsProps) {
  return <YearFilter years={years} selected={selected} onSelect={onSelect} accent="magenta" />;
}
