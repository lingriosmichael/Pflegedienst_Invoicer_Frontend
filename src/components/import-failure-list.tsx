import type { ImportFailure, ImportFailureReason } from "@/lib/api";
import { formatDate } from "@/lib/format";

const REASON_LABELS: Record<ImportFailureReason, string> = {
  unsupported_care_account: "Pflegekonto wird nicht unterstützt",
  unreadable_section: "Abschnitt konnte nicht gelesen werden (unerwartetes PDF-Format)",
  incomplete_patient_identity: "Name oder Versicherungsnummer fehlt",
  coverage_exceeds_total: "Erstattungsbetrag ist höher als die Gesamtsumme",
  reversed_service_period: "Pflegezeitraum endet vor seinem Beginn",
  service_total_mismatch: "Leistungspositionen ergeben nicht die Gesamtsumme",
  missing_source_identity: "Abschnitt hat keine eindeutige Kennung",
  invalid_value: "Ungültiger Betrag oder Wert im Abschnitt",
  unexpected_error: "Unerwarteter Fehler beim Speichern",
};

function describe(failure: ImportFailure) {
  const reason = failure.reason ? REASON_LABELS[failure.reason] : undefined;
  return reason ?? failure.reason_text ?? `Unbekannter Fehler (${failure.code})`;
}

function period(failure: ImportFailure) {
  if (!failure.period_start) return null;
  // glossary-de.md §7: always TT.MM.JJJJ on screen.
  return failure.period_end && failure.period_end !== failure.period_start
    ? `${formatDate(failure.period_start)} – ${formatDate(failure.period_end)}`
    : formatDate(failure.period_start);
}

export function ImportFailureList({ failures }: { failures: ImportFailure[] }) {
  if (failures.length === 0) return null;

  return (
    <ul className="mt-3 flex flex-col gap-2" aria-label="Nicht übernommene Einträge">
      {failures.map((failure) => {
        const details = [
          failure.care_account && `Pflegekonto ${failure.care_account}`,
          period(failure),
          failure.section_number && `Abschnitt ${failure.section_number} im PDF`,
        ].filter(Boolean);

        return (
          <li key={failure.chunk_id} className="rounded-lg border border-red/25 bg-red-soft p-3">
            <p className="font-medium text-text-primary">{failure.patient_name ?? "Patient unbekannt"}</p>
            {details.length > 0 && <p className="text-label text-text-secondary">{details.join(" · ")}</p>}
            <p className="mt-1 text-danger-foreground">{describe(failure)}</p>
            <p className="mt-1 break-all font-mono text-caption text-text-secondary" title={failure.chunk_id}>
              Kennung {failure.chunk_id.slice(0, 12)}…
            </p>
          </li>
        );
      })}
    </ul>
  );
}
