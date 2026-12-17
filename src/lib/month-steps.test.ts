// Run with `npm test` (node --test, Node ≥ 22.18 strips the types).
import { test } from "node:test"
import assert from "node:assert/strict"

import { DASHBOARD_FIXTURES, baseSummary } from "./dashboard-fixtures.ts"
import { deriveMonthOverview, type StepState } from "./month-steps.ts"
import {
  billingMonthOptions,
  defaultBillingMonth,
  resolveBillingMonth,
  shiftBillingMonth,
} from "./billing-month.ts"

const states = (key: keyof typeof DASHBOARD_FIXTURES): StepState[] =>
  deriveMonthOverview(DASHBOARD_FIXTURES[key]()).steps.map((s) => s.state)

test("A: new month points at the import", () => {
  const o = deriveMonthOverview(DASHBOARD_FIXTURES.A())
  assert.deepEqual(o.steps.map((s) => s.state), ["open", "open", "open", "open"])
  assert.equal(o.next?.label, "Abrechnungsdatei importieren")
  assert.match(o.next!.href, /^\/abrechnungen\/neu\/upload\?monat=112026$/)
  assert.equal(o.steps[1].details[0].text, "Nach dem Import")
  assert.equal(o.steps[3].details[0].text, "Nach dem Import")
  // Cross-month row stays visible in a new month.
  assert.ok(o.rows.some((r) => r.key === "entlastung-released"))
  assert.equal(o.rows[0].key, "step-import")
  assert.equal(o.rows[0].tone, "next")
})

test("A: no import and statement_registered null still waits for the import", () => {
  const s = DASHBOARD_FIXTURES.A()
  s.rzh!.month.statement_registered = null
  const o = deriveMonthOverview(s)
  assert.equal(o.steps[1].state, "open")
  assert.equal(o.steps[1].details[0].text, "Nach dem Import")
  assert.equal(o.next?.step, "import")
})

test("B: failed sections block step 1", () => {
  const o = deriveMonthOverview(DASHBOARD_FIXTURES.B())
  assert.equal(o.steps[0].state, "needs_attention")
  assert.equal(o.steps[0].title, "2 Abschnitte nicht übernommen")
  assert.equal(o.next?.label, "Abschnitte prüfen")
  assert.match(o.next!.href, /file=RZH_11_2026\.pdf/)
})

test("step 1 needs SGB XI and Entlastungsleistung, SGB V and VP are hints", () => {
  const s = baseSummary()
  s.import!.modes.entleistung = { imported: false, committed: 0, duplicates: 0, failed_open: 0 }
  let o = deriveMonthOverview(s)
  assert.equal(o.steps[0].state, "in_progress")
  assert.equal(o.steps[0].title, "Entlastungsleistung noch nicht importiert")
  assert.equal(o.next?.label, "Import fortsetzen")

  const t = baseSummary()
  t.import!.modes.sgbv = { imported: false, committed: 0, duplicates: 0, failed_open: 0 }
  o = deriveMonthOverview(t)
  assert.equal(o.steps[0].state, "done")
  assert.ok(o.steps[0].details.some((d) => d.text === "SGB\u00a0V noch nicht importiert"))
})

test("C: Absetzungen make step 2 the next step, with the 7-day reminder", () => {
  const o = deriveMonthOverview(DASHBOARD_FIXTURES.C())
  assert.deepEqual(o.steps.map((s) => s.state), ["done", "needs_attention", "done", "in_progress"])
  assert.equal(o.steps[1].title, "5 Absetzungen warten auf Ihre Entscheidung")
  assert.deepEqual(o.steps[1].details[0], { text: "davon 2 seit mehr als 7 Tagen", tone: "warning" })
  assert.equal(o.next?.label, "Absetzungen prüfen")
  assert.match(o.next!.href, /#pruefen$/)
  assert.ok(o.rows.some((r) => r.key === "issued-not-sent"))
})

test("C2: unregistered RZH file", () => {
  const o = deriveMonthOverview(DASHBOARD_FIXTURES.C2())
  assert.equal(o.steps[1].state, "open")
  assert.equal(o.next?.label, "RZH-Datei erfassen")
  assert.match(o.next!.href, /#erfassen$/)
  // Step 3 waits for drafts.
  assert.equal(o.steps[2].state, "in_progress")
})

test("only unmatched Absetzungen: step 2 done with a hint", () => {
  const s = baseSummary()
  s.rzh!.month.unmatched = 1
  const o = deriveMonthOverview(s)
  assert.equal(o.steps[1].state, "done")
  assert.equal(o.steps[1].details[0].text, "1 Absetzung wartet auf einen späteren Import")
})

test("statement_registered null falls back to all months", () => {
  const s = baseSummary()
  s.rzh!.month.statement_registered = null
  s.rzh!.all = { open: 2, decision_needed: 2, unmatched: 0, overdue: 0 }
  const o = deriveMonthOverview(s)
  assert.equal(o.steps[1].state, "needs_attention")
  assert.ok(o.steps[1].details.some((d) => d.text === "alle Monate"))
})

test("D: held-back late blocks, unfinished older month row", () => {
  const o = deriveMonthOverview(DASHBOARD_FIXTURES.D())
  assert.equal(o.steps[2].state, "needs_attention")
  assert.equal(o.steps[2].title, "1 nachgereichte Leistung zurückgehalten")
  assert.equal(o.next?.label, "Nachgereichte Leistungen prüfen")
  const row = o.rows.find((r) => r.key === "unfinished-months")
  assert.equal(row?.title, "Oktober 2026 ist noch nicht abgeschlossen")
  assert.equal(row?.href, "/dashboard?monat=102026")
})

test("E: issued invoices, failed issue is a blocker", () => {
  const ok = deriveMonthOverview(baseSummary())
  assert.equal(ok.steps[3].title, "58 Rechnungen ausgestellt · 3.104,70\u00a0€")
  assert.equal(ok.steps[3].details[0].text, "am 13.12.2026")

  const o = deriveMonthOverview(DASHBOARD_FIXTURES.E())
  assert.equal(o.steps[3].state, "needs_attention")
  assert.equal(o.next?.label, "Fehlende Rechnungen ausstellen")
  assert.equal(o.rows[0].tone, "danger")
})

test("E: new drafts after issuing put step 4 back to In Arbeit", () => {
  const s = baseSummary()
  s.corrections!.drafts = 3
  const o = deriveMonthOverview(s)
  assert.equal(o.steps[3].state, "in_progress")
  assert.equal(o.steps[3].details[0].text, "58 Rechnungen bereits ausgestellt")
  assert.equal(o.next?.label, "Rechnungen ausstellen")
})

test("F: open Absetzungen do not block issuing, but step 2 comes first", () => {
  assert.deepEqual(states("F"), ["done", "needs_attention", "done", "in_progress"])
  assert.equal(deriveMonthOverview(DASHBOARD_FIXTURES.F()).next?.step, "rzh")
})

test("G: nothing to do, next month link only when imported", () => {
  const o = deriveMonthOverview(DASHBOARD_FIXTURES.G())
  assert.equal(o.allDone, true)
  assert.equal(o.next, null)
  assert.equal(o.rows[0].key, "all-done")
  assert.equal(o.rows[0].href, "/dashboard?monat=122026")
  assert.ok(o.rows.slice(1).every((r) => r.tone === "done"))

  const plain = deriveMonthOverview(baseSummary())
  assert.equal(plain.rows[0].href, undefined)
})

test("G: months_with_import null does not throw", () => {
  const s = DASHBOARD_FIXTURES.G()
  s.months_with_import = null
  const o = deriveMonthOverview(s)
  assert.equal(o.rows[0].key, "all-done")
  assert.equal(o.rows[0].href, undefined)
})

test("G variant: no private share means no invoices needed", () => {
  const s = baseSummary()
  s.invoices = { issued: 0, issued_total_cents: 0, last_issued_at: null, issue_failed: 0, entlastung_confirmed_ready: 0 }
  const o = deriveMonthOverview(s)
  assert.equal(o.steps[3].state, "done")
  assert.equal(o.steps[3].title, "Keine Rechnungen nötig")
})

test("H: a missing section is unavailable and skipped for the next action", () => {
  const o = deriveMonthOverview(DASHBOARD_FIXTURES.H())
  assert.equal(o.steps[1].state, "unavailable")
  assert.equal(o.allDone, false)
  assert.equal(o.next, null)
})

test("a sent invoice is not a draft: drafts come only from the summary", () => {
  const o = deriveMonthOverview(baseSummary())
  assert.equal(o.steps[3].state, "done")
})

test("months: default is the previous calendar month, also across the year", () => {
  assert.equal(defaultBillingMonth(new Date(2026, 11, 16)), "112026")
  assert.equal(defaultBillingMonth(new Date(2027, 0, 2)), "122026")
  assert.equal(shiftBillingMonth("012026", -1), "122025")
  assert.equal(resolveBillingMonth("012027", new Date(2026, 11, 16)), "112026") // future
  assert.equal(resolveBillingMonth("132026", new Date(2026, 11, 16)), "112026") // invalid
  assert.equal(resolveBillingMonth("092026", new Date(2026, 11, 16)), "092026")
  const options = billingMonthOptions(new Date(2026, 11, 16))
  assert.equal(options.length, 24)
  assert.equal(options[0], "122026")
  assert.equal(options[23], "012025")
})

test("V6: outdated PDFs get their own row, the month is not marked as failed", () => {
  const s = DASHBOARD_FIXTURES.D()
  s.invoices = { ...s.invoices!, pdf_outdated: 2 }
  const o = deriveMonthOverview(s)
  const row = o.rows.find((r) => r.key === "pdf-outdated")
  assert.ok(row)
  assert.equal(row.title, "2 PDFs zeigen noch alte Beträge")
  assert.equal(row.tone, "warning")
  assert.match(row.href!, /^\/rechnungsverwaltung/)
  assert.notEqual(o.steps[3].state, "needs_attention")

  s.invoices = { ...s.invoices!, pdf_outdated: 1 }
  assert.equal(deriveMonthOverview(s).rows.find((r) => r.key === "pdf-outdated")?.title, "1 PDF zeigt noch alte Beträge")
  s.invoices = { ...s.invoices!, pdf_outdated: 0 }
  assert.ok(!deriveMonthOverview(s).rows.some((r) => r.key === "pdf-outdated"))
})
