// Run with `npm test`. Synthetic patients only (spec §7 fixtures).
import { test } from "node:test"
import assert from "node:assert/strict"

import type { VerordnungGap, VerordnungLine } from "./api.ts"
import {
  countByStatus,
  effectiveGapCount,
  gapLine,
  gapTitle,
  matchesName,
  restText,
  slugFromStatus,
  sortLines,
  statusFromSlug,
  verordnungGapCount,
  zeitraumText,
} from "./verordnungen.ts"

/** One item as GET /verordnungen sends it (backend PR #26, spec §9.12). */
function line(id: string, overrides: Partial<VerordnungLine> = {}): VerordnungLine {
  return {
    verordnung_id: id,
    form_id: `vof_${id}`,
    patient_id: "pat_erika",
    patient_name: "Beispiel, Erika",
    linked: true,
    kvnr_masked: "…4567",
    leistung_key: "kompression",
    leistung: "Kompression",
    leistung_text: "",
    haeufigkeit: "2× täglich",
    valid_from: "2026-10-01",
    valid_to: "2026-12-24",
    status: "laeuft_bald_ab",
    status_label: "Läuft bald ab",
    rest_days: 3,
    starts_in_future: false,
    arzt: "Dr. Beispielarzt",
    krankenkasse: "Musterkasse",
    has_photo: true,
    no_follow_up: false,
    confirmed_at: "2026-10-01T09:00:00+02:00",
    current: true,
    ...overrides,
  }
}

function gap(overrides: Partial<VerordnungGap> = {}): VerordnungGap {
  return {
    patient_id: 17,
    patient_name: "Muster, Hans",
    kind: "luecken",
    uncovered_days: 4,
    gaps: [{ from: "2026-12-21", to: "2026-12-24" }],
    hinweis: "ohne gültige Verordnung: 21.12.–24.12.2026",
    ...overrides,
  }
}

test("sort: Läuft bald ab, then Abgelaufen (latest end first), then Gültig, ties by name and Leistung", () => {
  const lines = [
    line("g1", { patient_name: "Zeta, Anna", valid_to: "2027-02-01", status: "gueltig", rest_days: 40 }),
    line("a1", { patient_name: "Alt, Otto", valid_to: "2026-11-01", status: "abgelaufen", rest_days: -50 }),
    line("b1", { patient_name: "Muster, Hans", valid_to: "2026-12-27", status: "laeuft_bald_ab", rest_days: 6 }),
    line("a2", { patient_name: "Neu, Nina", valid_to: "2026-12-20", status: "abgelaufen", rest_days: -1 }),
    line("b2", { patient_name: "Beispiel, Erika", valid_to: "2026-12-24", leistung: "Wundversorgung" }),
    line("b3", { patient_name: "Beispiel, Erika", valid_to: "2026-12-24", leistung: "Kompression" }),
    line("b4", { patient_name: "Arm, Ute", valid_to: "2026-12-24", status: "laeuft_bald_ab", rest_days: 3 }),
    line("g2", { patient_name: "Bach, Eva", valid_to: "2027-01-15", status: "gueltig", rest_days: 25 }),
  ]
  assert.deepEqual(
    sortLines(lines).map((item) => item.verordnung_id),
    ["b4", "b3", "b2", "b1", "a2", "a1", "g2", "g1"]
  )
  // The input stays as it was (the query cache owns it).
  assert.equal(lines[0].verordnung_id, "g1")
})

test("one row per line: two Leistungen of one form stay two lines", () => {
  const lines = sortLines([
    line("vo_1", { form_id: "vof_a" }),
    line("vo_2", { form_id: "vof_a", leistung_key: "wundversorgung", leistung: "Wundversorgung", haeufigkeit: "wöchentlich" }),
  ])
  assert.equal(lines.length, 2)
})

test("counts per status", () => {
  const lines = [line("a", { status: "gueltig" }), line("b", { status: "abgelaufen" }), line("c", { status: "abgelaufen" })]
  assert.deepEqual(countByStatus(lines), { gueltig: 1, laeuft_bald_ab: 0, abgelaufen: 2 })
})

test("name search: any word order, case, accents and the comma do not matter", () => {
  assert.equal(matchesName("Muster, Hans", ""), true)
  assert.equal(matchesName("Muster, Hans", "  "), true)
  assert.equal(matchesName("Muster, Hans", "hans muster"), true)
  assert.equal(matchesName("Muster, Hans", "Muster, H"), true)
  assert.equal(matchesName("Müller-Lüdenscheidt, Jörg", "muller jorg"), true)
  assert.equal(matchesName("Weiß, Grete", "weiss"), true)
  assert.equal(matchesName("Muster, Hans", "probe"), false)
  assert.equal(matchesName("Muster, Hans", "hans probe"), false)
})

test("status filter slugs round-trip; unknown slugs are Alle", () => {
  assert.equal(statusFromSlug("laeuft-bald-ab"), "laeuft_bald_ab")
  assert.equal(slugFromStatus("abgelaufen"), "abgelaufen")
  assert.equal(statusFromSlug("bald"), null)
  assert.equal(statusFromSlug(null), null)
  assert.equal(slugFromStatus(null), null)
})

test("Gültig (von–bis) and the rest text (AC 5 boundaries: 7 and 0 days are Läuft bald ab)", () => {
  assert.equal(zeitraumText("2026-10-01", "2026-12-24"), "01.10.–24.12.2026")
  assert.equal(zeitraumText("2026-12-25", "2027-03-31"), "25.12.2026–31.03.2027")
  assert.equal(zeitraumText("2026-12-24", "2026-12-24"), "24.12.2026")
  assert.equal(restText({ status: "laeuft_bald_ab", rest_days: 7 }), "noch 7 Tage")
  assert.equal(restText({ status: "laeuft_bald_ab", rest_days: 1 }), "noch 1 Tag")
  assert.equal(restText({ status: "laeuft_bald_ab", rest_days: 0 }), "endet heute")
  assert.equal(restText({ status: "gueltig", rest_days: 8 }), null)
  assert.equal(restText({ status: "abgelaufen", rest_days: -1 }), null)
})

test("a line that starts in the future is Gültig with \"ab {von}\" (BR-3, AC 7 Folgeverordnung)", () => {
  const future = line("vo_f", { valid_from: "2026-12-23", valid_to: "2027-03-31", status: "gueltig", rest_days: 101, starts_in_future: true })
  assert.equal(restText(future), "ab 23.12.2026")
  // Already started: no text next to Gültig.
  assert.equal(restText({ ...future, starts_in_future: false }), null)
  // A short future line that already counts as Läuft bald ab still says when it starts.
  assert.equal(
    restText(line("vo_s", { valid_from: "2026-12-22", valid_to: "2026-12-24", rest_days: 4, starts_in_future: true })),
    "ab 22.12.2026"
  )
})

test("gap lines show the backend's hinweis (AC 8 and AC 9)", () => {
  assert.deepEqual(gapLine(gap()), { name: "Muster, Hans", text: "ohne gültige Verordnung: 21.12.–24.12.2026" })
  assert.deepEqual(
    gapLine(gap({ patient_name: "Probe, Gisela", kind: "keine_verordnung", gaps: [], hinweis: "Keine Verordnung erfasst" })),
    { name: "Probe, Gisela", text: "Keine Verordnung erfasst" }
  )
  // Without a hinweis (never expected): still a sensible line.
  assert.equal(gapLine(gap({ kind: "keine_verordnung", hinweis: "" })).text, "Keine Verordnung erfasst")
  assert.equal(gapLine(gap({ hinweis: "" })).text, "ohne gültige Verordnung")
})

test("gap title is singular for one patient", () => {
  assert.equal(gapTitle(1), "1 Patient ohne gültige Verordnung")
  assert.equal(gapTitle(3), "3 Patienten ohne gültige Verordnung")
})

test("step 1 hint count: only when the check is on and someone is uncovered (AC 10)", () => {
  const counts = { enabled: true, check_from: "2026-12-01", patients_checked: 4, patients_with_gaps: 2 }
  assert.equal(verordnungGapCount(undefined), 0)
  assert.equal(verordnungGapCount({}), 0)
  assert.equal(verordnungGapCount({ verordnung_check: null }), 0)
  assert.equal(verordnungGapCount({ verordnung_check: { ...counts, enabled: false, check_from: null } }), 0)
  assert.equal(verordnungGapCount({ verordnung_check: { ...counts, patients_with_gaps: 0 } }), 0)
  assert.equal(verordnungGapCount({ verordnung_check: counts }), 2)
})

test("step 1 count: the check's own answer wins over the summary", () => {
  assert.equal(effectiveGapCount(0, null), 0)
  assert.equal(effectiveGapCount(0, { enabled: true, count: 3 }), 0)
  // Not answered yet: the summary count.
  assert.equal(effectiveGapCount(2, undefined), 2)
  assert.equal(effectiveGapCount(2, { enabled: true, count: 3 }), 3)
  assert.equal(effectiveGapCount(2, { enabled: true, count: 0 }), 0)
  assert.equal(effectiveGapCount(2, { enabled: false, count: 2 }), 0)
})
