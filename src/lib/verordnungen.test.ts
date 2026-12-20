// Run with `npm test`. Synthetic patients only (spec §7 fixtures).
import { test } from "node:test"
import assert from "node:assert/strict"

import type { VerordnungLine } from "./api.ts"
import {
  countByStatus,
  gapLine,
  gapRangeText,
  gapTitle,
  groupRows,
  restText,
  slugFromStatus,
  sortRows,
  statusFromSlug,
  verordnungGaps,
  zeitraumText,
} from "./verordnungen.ts"

function line(id: string, overrides: Partial<VerordnungLine> = {}): VerordnungLine {
  return {
    verordnung_id: id,
    form_id: `vof_${id}`,
    patient_id: "pat_erika",
    patient_name: "Beispiel, Erika",
    leistung_key: "kompression",
    leistung_label: "Kompression",
    valid_from: "2026-10-01",
    valid_to: "2026-12-24",
    status: "laeuft_bald_ab",
    rest_days: 3,
    has_photo: true,
    ...overrides,
  }
}

test("lines of one form with the same dates become one row with every Leistung", () => {
  const rows = groupRows([
    line("vo_1", { form_id: "vof_a", has_photo: false }),
    line("vo_2", { form_id: "vof_a", leistung_key: "wundversorgung", leistung_label: "Wundversorgung" }),
  ])
  assert.equal(rows.length, 1)
  assert.deepEqual(rows[0].leistungen, ["Kompression", "Wundversorgung"])
  // The photo of the form opens from whichever line still has it.
  assert.equal(rows[0].photoId, "vo_2")
})

test("lines of one form with their own dates stay separate rows", () => {
  const rows = groupRows([
    line("vo_1", { form_id: "vof_a" }),
    line("vo_2", { form_id: "vof_a", valid_to: "2027-03-31", status: "gueltig", rest_days: 100 }),
  ])
  assert.equal(rows.length, 2)
})

test("the same form id for two patients never merges", () => {
  const rows = groupRows([
    line("vo_1", { form_id: "vof_a" }),
    line("vo_2", { form_id: "vof_a", patient_id: 17, patient_name: "Muster, Hans" }),
  ])
  assert.equal(rows.length, 2)
})

test("unlinked lines (patient_id null) group by the confirmed name", () => {
  const rows = groupRows([
    line("vo_1", { form_id: "vof_a", patient_id: null, patient_name: "Probe, Gisela" }),
    line("vo_2", { form_id: "vof_a", patient_id: null, patient_name: "Probe, Gisela", leistung_label: "Verband" }),
  ])
  assert.equal(rows.length, 1)
  assert.equal(rows[0].photoId, "vo_1")
})

test("no photo stored: no photo id", () => {
  assert.equal(groupRows([line("vo_1", { has_photo: false })])[0].photoId, null)
})

test("sort: Läuft bald ab, then Abgelaufen (latest end first), then Gültig, ties by name", () => {
  const rows = groupRows([
    line("g1", { patient_name: "Zeta, Anna", valid_to: "2027-02-01", status: "gueltig", rest_days: 40 }),
    line("a1", { patient_name: "Alt, Otto", valid_to: "2026-11-01", status: "abgelaufen", rest_days: -50 }),
    line("b1", { patient_name: "Muster, Hans", valid_to: "2026-12-27", status: "laeuft_bald_ab", rest_days: 6 }),
    line("a2", { patient_name: "Neu, Nina", valid_to: "2026-12-20", status: "abgelaufen", rest_days: -1 }),
    line("b2", { patient_name: "Beispiel, Erika", valid_to: "2026-12-24", status: "laeuft_bald_ab", rest_days: 3 }),
    line("b3", { patient_name: "Arm, Ute", valid_to: "2026-12-24", status: "laeuft_bald_ab", rest_days: 3 }),
    line("g2", { patient_name: "Bach, Eva", valid_to: "2027-01-15", status: "gueltig", rest_days: 25 }),
  ])
  assert.deepEqual(
    sortRows(rows).map((row) => row.patientName),
    ["Arm, Ute", "Beispiel, Erika", "Muster, Hans", "Neu, Nina", "Alt, Otto", "Bach, Eva", "Zeta, Anna"]
  )
})

test("counts per status", () => {
  const rows = groupRows([
    line("a", { status: "gueltig" }),
    line("b", { status: "abgelaufen", form_id: "x" }),
    line("c", { status: "abgelaufen", form_id: "y" }),
  ])
  assert.deepEqual(countByStatus(rows), { gueltig: 1, laeuft_bald_ab: 0, abgelaufen: 2 })
})

test("status filter slugs round-trip; unknown slugs are Alle", () => {
  assert.equal(statusFromSlug("laeuft-bald-ab"), "laeuft_bald_ab")
  assert.equal(slugFromStatus("abgelaufen"), "abgelaufen")
  assert.equal(statusFromSlug("bald"), null)
  assert.equal(statusFromSlug(null), null)
  assert.equal(slugFromStatus(null), null)
})

test("Zeitraum and the rest text (AC 5 boundaries: 7 and 0 days are Läuft bald ab)", () => {
  assert.equal(zeitraumText("2026-10-01", "2026-12-24"), "01.10.2026 – 24.12.2026")
  assert.equal(restText({ status: "laeuft_bald_ab", restDays: 7 }), "noch 7 Tage")
  assert.equal(restText({ status: "laeuft_bald_ab", restDays: 1 }), "noch 1 Tag")
  assert.equal(restText({ status: "laeuft_bald_ab", restDays: 0 }), "endet heute")
  assert.equal(restText({ status: "gueltig", restDays: 8 }), null)
  assert.equal(restText({ status: "abgelaufen", restDays: -1 }), null)
})

test("gap ranges: AC 8 wording, one day, year end", () => {
  assert.equal(gapRangeText("2026-12-21", "2026-12-24"), "21.12.–24.12.2026")
  assert.equal(gapRangeText("2026-12-21", "2026-12-21"), "21.12.2026")
  assert.equal(gapRangeText("2026-12-28", "2027-01-03"), "28.12.2026–03.01.2027")
})

test("gap lines: AC 8 and AC 9", () => {
  assert.deepEqual(
    gapLine({ patient_id: 17, patient_name: "Muster, Hans", kind: "gaps", ranges: [{ from: "2026-12-21", to: "2026-12-24" }] }),
    { name: "Muster, Hans", text: "ohne gültige Verordnung: 21.12.–24.12.2026" }
  )
  assert.deepEqual(
    gapLine({
      patient_id: "pat_a",
      patient_name: "Beispiel, Erika",
      kind: "gaps",
      ranges: [
        { from: "2026-12-01", to: "2026-12-02" },
        { from: "2026-12-30", to: "2026-12-30" },
      ],
    }).text,
    "ohne gültige Verordnung: 01.12.–02.12.2026, 30.12.2026"
  )
  assert.deepEqual(gapLine({ patient_id: "pat_g", patient_name: "Probe, Gisela", kind: "none", ranges: [] }), {
    name: "Probe, Gisela",
    text: "Keine Verordnung erfasst",
  })
})

test("gap title is singular for one patient", () => {
  assert.equal(gapTitle(1), "1 Patient ohne gültige Verordnung")
  assert.equal(gapTitle(3), "3 Patienten ohne gültige Verordnung")
})

test("step 1 hint only when the summary has uncovered patients", () => {
  assert.equal(verordnungGaps(undefined), null)
  assert.equal(verordnungGaps({}), null)
  assert.equal(verordnungGaps({ sgbv: null }), null)
  assert.equal(verordnungGaps({ sgbv: { verordnung_gaps: { count: 0, rows: [] } } }), null)
  const gaps = { count: 1, rows: [{ patient_id: 1, patient_name: "Muster, Hans", kind: "none" as const, ranges: [] }] }
  assert.equal(verordnungGaps({ sgbv: { verordnung_gaps: gaps } }), gaps)
})
