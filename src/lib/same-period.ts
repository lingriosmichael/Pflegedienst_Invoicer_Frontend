// Same-period conflicts (backend PR 13): two files of a month bill the same
// patient, Pflegekonto and period differently. Pure helpers for step 1
// (same-period-conflicts.tsx), covered by same-period.test.ts.

import type { SamePeriodConflict, SamePeriodEntry } from "./api"
import { formatDate } from "./format.ts"

const ACCOUNT_BY_EVENT_TYPE: Record<string, string> = {
  SGBXI: "SGB\u00a0XI",
  SGBV: "SGB\u00a0V",
  Verhinderungspflege: "Verhinderungspflege",
  Entleistung: "Entlastungsleistung",
}

/** "SGB XI", never the stored event type ("Entleistung"). */
export function conflictAccountLabel(eventType: string | null): string {
  return (eventType && ACCOUNT_BY_EVENT_TYPE[eventType]) || "Pflegekonto unbekannt"
}

/** "01.05.2026 – 31.05.2026" (glossary-de.md §7: TT.MM.JJJJ, never the ISO date). Null without dates. */
export function conflictPeriod(conflict: Pick<SamePeriodConflict, "period_start_date" | "period_end_date">): string | null {
  const dates = [conflict.period_start_date, conflict.period_end_date].filter((d): d is string => !!d)
  if (dates.length === 0) return null
  return [...new Set(dates)].map((d) => formatDate(d)).join(" – ")
}

/** The file an entry came from; entries from before files were recorded on them have none. */
export function entryFileName(entry: Pick<SamePeriodEntry, "file_display_name">): string {
  return entry.file_display_name || "frühere Datei"
}

/** A service line as compared between the entries: code, quantity and line total. */
export function lineKey(line: SamePeriodEntry["services"][number]): string {
  return `${line.service_code ?? ""}|${line.quantity_value ?? ""}|${line.line_total_cents}`
}

const BLOCKED: Record<NonNullable<SamePeriodEntry["discard_blocked_reason"]>, string> = {
  invoice_issued: "hat eine ausgestellte Rechnung",
  rzh_matched: "ist einer RZH-Absetzung zugeordnet",
  entlastung_ledger: "ist im Entlastungsbetrag-Jahreskonto verbucht",
}

/**
 * Why `entry` cannot be kept: keeping it removes the others, and one of them
 * can only be kept (issued invoice, RZH match, ledger booking). Null: it can.
 */
export function keepBlockedText(entry: SamePeriodEntry, entries: SamePeriodEntry[]): string | null {
  const blocker = entries.find((other) => other.care_event_id !== entry.care_event_id && !other.can_discard)
  if (!blocker) return null
  const reason = blocker.discard_blocked_reason ? BLOCKED[blocker.discard_blocked_reason] : "kann nicht entfernt werden"
  return `Der Eintrag aus ${entryFileName(blocker)} ${reason} und bleibt.`
}
