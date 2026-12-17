import { TriangleAlert } from "lucide-react";
import type { LateBlockConflict } from "@/lib/api";
import { formatPeriod } from "@/lib/format";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";

const euro = (value: number) => value.toLocaleString("de-DE", { style: "currency", currency: "EUR" });

/** "082026" -> "08/2026" */
const formatMonth = (month: string) => `${month.slice(0, 2)}/${month.slice(2)}`;

export function LateBlockConflictList({ conflicts }: { conflicts: LateBlockConflict[] }) {
  if (conflicts.length === 0) return null;

  return (
    <Alert variant="warning">
      <TriangleAlert strokeWidth={1.75} aria-hidden="true" />
      <AlertTitle>Nachgereichte Leistungen – bitte manuell prüfen</AlertTitle>
      <AlertDescription>
        <p>
          Diese Leistungen gehören zu einem früheren Monat, für den bereits eine SGB-XI-Abrechnung besteht. Die
          Pflegekasse zahlt den Pflegegrad-Höchstbetrag nur einmal pro Monat, deshalb wurden sie nicht automatisch
          abgerechnet.
        </p>
        <ul className="mt-2 flex flex-col gap-2" aria-label="Zurückgehaltene Leistungen">
          {conflicts.map((conflict) => (
            <li key={conflict.care_event_id} className="rounded-md border border-amber/30 bg-surface p-3 text-text-primary">
              <p className="font-medium">{conflict.patient_name}</p>
              <p className="text-table text-text-secondary tabular-nums">
                Leistungsmonat {formatMonth(conflict.service_month)} ·{" "}
                {formatPeriod(conflict.period_start_date, conflict.period_end_date)} · {euro(conflict.sum_total)}
              </p>
              <p className="text-table text-text-secondary tabular-nums">
                {conflict.existing_invoice_numbers.length > 0
                  ? `Bestehende Rechnung: ${conflict.existing_invoice_numbers.join(", ")}`
                  : "Bestehende Abrechnung ohne Rechnungsnummer"}
              </p>
            </li>
          ))}
        </ul>
      </AlertDescription>
    </Alert>
  );
}
