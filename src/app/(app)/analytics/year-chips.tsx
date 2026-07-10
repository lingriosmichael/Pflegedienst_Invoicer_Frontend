"use client";

import { Badge } from "@/components/ui/badge";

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
  if (years.length === 0) return null;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="text-sm font-semibold">Jahr:</span>
      {years.map((year) => (
        <Badge
          key={year}
          variant={selected === year ? "default" : "outline"}
          className="cursor-pointer"
          onClick={() => onSelect(year)}
        >
          {year}
        </Badge>
      ))}
    </div>
  );
}
