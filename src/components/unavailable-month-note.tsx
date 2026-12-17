"use client";

import { CalendarX } from "lucide-react";

import { unavailableMonthNote } from "@/lib/billing-month";
import { Alert, AlertTitle } from "@/components/ui/alert";

/**
 * M9 (QA 17 Dec 2026): `?monat=` asked for a month the page cannot show.
 * The page shows another month and says so here instead of switching silently.
 */
export function UnavailableMonthNote({ requested, shown }: { requested: string | null | undefined; shown: string }) {
  const note = unavailableMonthNote(requested, shown);
  if (!note) return null;
  return (
    <Alert variant="warning" role="status">
      <CalendarX strokeWidth={1.75} aria-hidden="true" />
      <AlertTitle className="font-medium">{note}</AlertTitle>
    </Alert>
  );
}
