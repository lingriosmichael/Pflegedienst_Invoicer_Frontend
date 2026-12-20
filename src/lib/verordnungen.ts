// Verordnungen list and the SGB V hint in "Monat abschließen" (spec
// verordnungen-whatsapp-agent.md §9.12, BR-3, BR-8). Pure and without React so
// `node --test` can load it (verordnungen.test.ts).

import type { VerordnungCheck, VerordnungCheckCounts, VerordnungGap, VerordnungLine, VerordnungStatus } from "./api"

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

const STATUS_RANK: Record<VerordnungStatus, number> = { laeuft_bald_ab: 0, abgelaufen: 1, gueltig: 2 }
const collator = new Intl.Collator("de-DE", { sensitivity: "base" })

/**
 * One row per line (patient + Leistung, BR-4). Läuft bald ab first (soonest
 * end first), then Abgelaufen (most recently ended first: the ones someone can
 * still act on), then Gültig (soonest end first). Ties by patient, then Leistung.
 */
export function sortLines(lines: VerordnungLine[]): VerordnungLine[] {
  return [...lines].sort((a, b) => {
    const rank = STATUS_RANK[a.status] - STATUS_RANK[b.status]
    if (rank !== 0) return rank
    const byEnd = a.status === "abgelaufen" ? b.valid_to.localeCompare(a.valid_to) : a.valid_to.localeCompare(b.valid_to)
    if (byEnd !== 0) return byEnd
    return collator.compare(a.patient_name, b.patient_name) || collator.compare(a.leistung, b.leistung)
  })
}

export function countByStatus(lines: VerordnungLine[]): Record<VerordnungStatus, number> {
  const counts: Record<VerordnungStatus, number> = { gueltig: 0, laeuft_bald_ab: 0, abgelaufen: 0 }
  for (const line of lines) counts[line.status] += 1
  return counts
}

function fold(value: string): string {
  return value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .replace(/ß/g, "ss")
    .toLowerCase()
}

/**
 * Name search (§9.12), client-side only: every word must occur in the name,
 * in any order, ignoring case and accents ("hans muster" finds "Muster, Hans").
 */
export function matchesName(name: string, query: string): boolean {
  const words = fold(query).split(/[\s,]+/).filter(Boolean)
  if (words.length === 0) return true
  const haystack = fold(name)
  return words.every((word) => haystack.includes(word))
}

/** `2026-12-24` → `24.12.2026`; anything else unchanged. */
export function isoToGerman(value: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  return match ? `${match[3]}.${match[2]}.${match[1]}` : value
}

/**
 * Gültig (von–bis), in the AC 8 style: `01.10.–24.12.2026` within one year,
 * `25.12.2026–31.03.2027` across a year end, one day `24.12.2026`.
 */
export function zeitraumText(from: string, to: string): string {
  const a = /^(\d{4})-(\d{2})-(\d{2})$/.exec(from)
  const b = /^(\d{4})-(\d{2})-(\d{2})$/.exec(to)
  if (!a || !b) return `${isoToGerman(from)}–${isoToGerman(to)}`
  if (from === to) return isoToGerman(to)
  if (a[1] === b[1]) return `${a[3]}.${a[2]}.–${b[3]}.${b[2]}.${b[1]}`
  return `${isoToGerman(from)}–${isoToGerman(to)}`
}

/**
 * Next to the status badge: "ab 23.12.2026" for a line that starts in the
 * future (BR-3: Gültig with "ab {von}"); for Läuft bald ab "endet heute",
 * "noch 1 Tag", "noch 5 Tage". Nothing otherwise.
 */
export function restText(
  line: Pick<VerordnungLine, "status" | "rest_days"> & Partial<Pick<VerordnungLine, "starts_in_future" | "valid_from">>
): string | null {
  if (line.starts_in_future && line.valid_from) return `ab ${isoToGerman(line.valid_from)}`
  if (line.status !== "laeuft_bald_ab") return null
  if (line.rest_days <= 0) return "endet heute"
  return line.rest_days === 1 ? "noch 1 Tag" : `noch ${line.rest_days} Tage`
}

/** AC 8/9: the backend's ready `hinweis` ("ohne gültige Verordnung: 21.12.–24.12.2026" / "Keine Verordnung erfasst"). */
export function gapLine(gap: VerordnungGap): { name: string; text: string } {
  const fallback = gap.kind === "keine_verordnung" ? "Keine Verordnung erfasst" : "ohne gültige Verordnung"
  return { name: gap.patient_name, text: gap.hinweis?.trim() || fallback }
}

/** "1 Patient ohne gültige Verordnung", "3 Patienten ohne gültige Verordnung". */
export function gapTitle(count: number): string {
  return `${count} ${count === 1 ? "Patient" : "Patienten"} ohne gültige Verordnung`
}

/**
 * The step 1 SGB V hint count from `summary.verordnung_check`: 0 (no hint)
 * when the backend has no check, the section failed or the check is off.
 */
export function verordnungGapCount(summary: { verordnung_check?: VerordnungCheckCounts | null } | null | undefined): number {
  const check = summary?.verordnung_check
  if (!check || !check.enabled) return 0
  return Number.isFinite(check.patients_with_gaps) && check.patients_with_gaps > 0 ? check.patients_with_gaps : 0
}

/**
 * The step 1 count once GET /verordnungen/check has answered: the check is
 * newer than the summary, so "disabled" or 0 there hides the hint and the
 * count text on the collapsed step. Before it answers: the summary count.
 */
export function effectiveGapCount(summaryCount: number, check: Pick<VerordnungCheck, "enabled" | "count"> | null | undefined): number {
  if (summaryCount <= 0) return 0
  if (!check) return summaryCount
  return check.enabled && check.count > 0 ? check.count : 0
}
