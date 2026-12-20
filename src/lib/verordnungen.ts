// Verordnungen list and the SGB V hint in "Monat abschließen" (spec
// verordnungen-whatsapp-agent.md §9.12, BR-3, BR-8). Pure and without React so
// `node --test` can load it (verordnungen.test.ts).

import type { VerordnungGap, VerordnungGapSummary, VerordnungLine, VerordnungStatus } from "./api"

/** BR-3: the only three states (Michael, 18 Dec 2026). Tones from components.md §2. */
export const VERORDNUNG_STATUS: Record<VerordnungStatus, { label: string; tone: "success" | "warning" | "danger" }> = {
  gueltig: { label: "Gültig", tone: "success" },
  laeuft_bald_ab: { label: "Läuft bald ab", tone: "warning" },
  abgelaufen: { label: "Abgelaufen", tone: "danger" },
}

/** Filter chips in list order; `null` is "Alle". URL values use hyphens (`?status=laeuft-bald-ab`). */
export const STATUS_FILTERS: { slug: string; status: VerordnungStatus }[] = [
  { slug: "laeuft-bald-ab", status: "laeuft_bald_ab" },
  { slug: "abgelaufen", status: "abgelaufen" },
  { slug: "gueltig", status: "gueltig" },
]

export function statusFromSlug(slug: string | null | undefined): VerordnungStatus | null {
  return STATUS_FILTERS.find((filter) => filter.slug === slug)?.status ?? null
}

export function slugFromStatus(status: VerordnungStatus | null): string | null {
  return STATUS_FILTERS.find((filter) => filter.status === status)?.slug ?? null
}

/**
 * One row of the list: the Leistungen of one form that share patient and dates
 * (BR-1: a form with three Leistungen gives three lines). Lines of one form
 * with their own dates stay separate rows, each with its own status.
 */
export interface VerordnungRow {
  key: string
  patientName: string
  leistungen: string[]
  validFrom: string
  validTo: string
  status: VerordnungStatus
  restDays: number
  /** The line whose photo "Foto" opens; null when none is stored. */
  photoId: string | null
}

function patientKey(line: VerordnungLine): string {
  return line.patient_id === null || line.patient_id === "" ? `name:${line.patient_name}` : `id:${line.patient_id}`
}

export function groupRows(lines: VerordnungLine[]): VerordnungRow[] {
  const rows = new Map<string, VerordnungRow>()
  for (const line of lines) {
    const key = [patientKey(line), line.form_id, line.valid_from, line.valid_to].join("|")
    const row = rows.get(key)
    if (row) {
      if (!row.leistungen.includes(line.leistung_label)) row.leistungen.push(line.leistung_label)
      if (!row.photoId && line.has_photo) row.photoId = line.verordnung_id
      continue
    }
    rows.set(key, {
      key,
      patientName: line.patient_name,
      leistungen: [line.leistung_label],
      validFrom: line.valid_from,
      validTo: line.valid_to,
      status: line.status,
      restDays: line.rest_days,
      photoId: line.has_photo ? line.verordnung_id : null,
    })
  }
  return [...rows.values()]
}

const STATUS_RANK: Record<VerordnungStatus, number> = { laeuft_bald_ab: 0, abgelaufen: 1, gueltig: 2 }
const collator = new Intl.Collator("de-DE", { sensitivity: "base" })

/**
 * Läuft bald ab first (soonest end first), then Abgelaufen (most recently
 * ended first: the ones someone can still act on), then Gültig (soonest end
 * first). Ties by patient name.
 */
export function sortRows(rows: VerordnungRow[]): VerordnungRow[] {
  return [...rows].sort((a, b) => {
    const rank = STATUS_RANK[a.status] - STATUS_RANK[b.status]
    if (rank !== 0) return rank
    const byEnd = a.status === "abgelaufen" ? b.validTo.localeCompare(a.validTo) : a.validTo.localeCompare(b.validTo)
    return byEnd !== 0 ? byEnd : collator.compare(a.patientName, b.patientName)
  })
}

export function countByStatus(rows: VerordnungRow[]): Record<VerordnungStatus, number> {
  const counts: Record<VerordnungStatus, number> = { gueltig: 0, laeuft_bald_ab: 0, abgelaufen: 0 }
  for (const row of rows) counts[row.status] += 1
  return counts
}

/** `2026-12-24` → `24.12.2026`; anything else unchanged. */
export function isoToGerman(value: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  return match ? `${match[3]}.${match[2]}.${match[1]}` : value
}

/** `01.12.2026 – 31.03.2027` (list, glossary §7). */
export function zeitraumText(from: string, to: string): string {
  return `${isoToGerman(from)} – ${isoToGerman(to)}`
}

/** Next to "Läuft bald ab": "endet heute", "noch 1 Tag", "noch 5 Tage". Nothing for the other states. */
export function restText(row: Pick<VerordnungRow, "status" | "restDays">): string | null {
  if (row.status !== "laeuft_bald_ab") return null
  if (row.restDays <= 0) return "endet heute"
  return row.restDays === 1 ? "noch 1 Tag" : `noch ${row.restDays} Tage`
}

/**
 * AC 8 wording: `21.12.–24.12.2026`; one day `21.12.2026`; across a year end
 * `28.12.2026–03.01.2027`.
 */
export function gapRangeText(from: string, to: string): string {
  const a = /^(\d{4})-(\d{2})-(\d{2})$/.exec(from)
  const b = /^(\d{4})-(\d{2})-(\d{2})$/.exec(to)
  if (!a || !b) return `${from}–${to}`
  if (from === to) return isoToGerman(from)
  if (a[1] === b[1]) return `${a[3]}.${a[2]}.–${b[3]}.${b[2]}.${b[1]}`
  return `${isoToGerman(from)}–${isoToGerman(to)}`
}

/** AC 8/9: "Muster, Hans – ohne gültige Verordnung: 21.12.–24.12.2026" / "Probe, Gisela – Keine Verordnung erfasst". */
export function gapLine(gap: VerordnungGap): { name: string; text: string } {
  if (gap.kind === "none" || gap.ranges.length === 0) return { name: gap.patient_name, text: "Keine Verordnung erfasst" }
  return {
    name: gap.patient_name,
    text: `ohne gültige Verordnung: ${gap.ranges.map((range) => gapRangeText(range.from, range.to)).join(", ")}`,
  }
}

/** "1 Patient ohne gültige Verordnung", "3 Patienten ohne gültige Verordnung". */
export function gapTitle(count: number): string {
  return `${count} ${count === 1 ? "Patient" : "Patienten"} ohne gültige Verordnung`
}

/** The SGB V hint of step 1, or null when the backend has none or nothing is uncovered. */
export function verordnungGaps(summary: { sgbv?: { verordnung_gaps?: VerordnungGapSummary | null } | null } | undefined) {
  const gaps = summary?.sgbv?.verordnung_gaps
  return gaps && gaps.count > 0 && Array.isArray(gaps.rows) ? gaps : null
}
