// Run with `npm test` (node --test, Node ≥ 22.18 strips the types).
import { test } from "node:test"
import assert from "node:assert/strict"

import { DASHBOARD_FIXTURES, FILE_2, baseSummary, monthFile } from "./dashboard-fixtures.ts"
import { canLeaveStep, deriveMonthOverview, rzhFileProblems, type StepState } from "./month-steps.ts"
import {
  billingMonthOptions,
  closingHref,
  closingMonthOptions,
  defaultBillingMonth,
  resolveClosingMonth,
  resolveBillingMonth,
  shiftBillingMonth,
} from "./billing-month.ts"

const states = (key: keyof typeof DASHBOARD_FIXTURES): StepState[] =>
  deriveMonthOverview(DASHBOARD_FIXTURES[key]()).steps.map((s) => s.state)

test("A: new month points at the import", () => {
  const o = deriveMonthOverview(DASHBOARD_FIXTURES.A())
  assert.deepEqual(o.steps.map((s) => s.state), ["open", "open", "open", "open"])
  assert.equal(o.next?.label, "Monat abschließen")
  assert.equal(o.next!.href, "/monatsabschluss?monat=112026#import")
  assert.equal(o.steps[0].href, "/monatsabschluss?monat=112026#import")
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
  assert.equal(o.steps[0].title, "2 Einträge nicht übernommen")
  assert.equal(o.next!.href, "/monatsabschluss?monat=112026#import")
  // No file name in the URL any more: the page finds the import by month.
  assert.doesNotMatch(o.steps[0].href, /file=/)
})

test("step 1 needs SGB XI and Entlastungsleistung, SGB V and VP are hints", () => {
  const s = baseSummary()
  s.import!.modes.entleistung = { imported: false, committed: 0, duplicates: 0, failed_open: 0 }
  let o = deriveMonthOverview(s)
  assert.equal(o.steps[0].state, "in_progress")
  assert.equal(o.steps[0].title, "Entlastungsleistung noch nicht importiert")
  assert.equal(o.next?.step, "import")

  const t = baseSummary()
  t.import!.modes.sgbv = { imported: false, committed: 0, duplicates: 0, failed_open: 0 }
  o = deriveMonthOverview(t)
  assert.equal(o.steps[0].state, "done")
  assert.ok(o.steps[0].details.some((d) => d.text === "SGB\u00a0V noch nicht importiert"))
})

test("C: Absetzungen make step 2 the next step, with the 7-day reminder", () => {
  const o = deriveMonthOverview(DASHBOARD_FIXTURES.C())
  assert.deepEqual(o.steps.map((s) => s.state), ["done", "needs_attention", "done", "in_progress"])
  // M6: every open Absetzung of the month counts (5 waiting for a decision + 1 unmatched).
  assert.equal(o.steps[1].title, "6 Absetzungen offen")
  assert.deepEqual(o.steps[1].details[0], { text: "davon 2 seit mehr als 7 Tagen", tone: "warning" })
  assert.equal(o.next!.href, "/monatsabschluss?monat=112026#rzh")
  assert.equal(o.steps[1].href, "/rzh-abgleich?monat=112026#pruefen")
})

test("noch nicht versendet: this month's count and list only (Michael, 17 Dec)", () => {
  // The summary's receivables count covers all months: it never feeds the row.
  const s = DASHBOARD_FIXTURES.C()
  assert.equal(s.receivables!.issued_not_sent, 3)
  assert.equal(deriveMonthOverview(s).rows.find((r) => r.key === "issued-not-sent"), undefined)
  assert.equal(deriveMonthOverview(s, { issuedNotSentThisMonth: null }).rows.find((r) => r.key === "issued-not-sent"), undefined)
  assert.equal(deriveMonthOverview(s, { issuedNotSentThisMonth: 0 }).rows.find((r) => r.key === "issued-not-sent"), undefined)

  const notSent = deriveMonthOverview(s, { issuedNotSentThisMonth: 1 }).rows.find((r) => r.key === "issued-not-sent")
  assert.equal(notSent?.title, "1 Rechnung ausgestellt, noch nicht versendet")
  assert.equal(notSent?.href, "/rechnungen?monat=112026&status=ausgestellt")
  assert.equal(notSent?.details[0].text, "für November 2026")
  assert.ok(!notSent?.details.some((part) => part.text === "alle Monate"))
})

test("C2: unregistered RZH file", () => {
  const o = deriveMonthOverview(DASHBOARD_FIXTURES.C2())
  assert.equal(o.steps[1].state, "open")
  assert.equal(o.next?.step, "rzh")
  assert.match(o.steps[1].href, /^\/rzh-abgleich\?monat=112026#erfassen$/)
  // Step 3 waits for drafts.
  assert.equal(o.steps[2].state, "in_progress")
})

test("M6: only unmatched Absetzungen: step 2 is not 'Erledigt' while one is open", () => {
  const s = baseSummary()
  s.rzh!.month.unmatched = 1
  const o = deriveMonthOverview(s)
  assert.equal(o.steps[1].state, "needs_attention")
  assert.equal(o.steps[1].title, "1 Absetzung offen")
})

test("M6: one count for step 2 and the Übersicht tile", async () => {
  const { openAbsetzungen } = await import("./month-steps.ts")
  const c = DASHBOARD_FIXTURES.C()
  assert.deepEqual(openAbsetzungen(c), { count: 6, overdue: 2, allMonths: false, otherMonths: 1, otherMonthsOverdue: 0 })
  const s = baseSummary()
  s.rzh!.month.statement_registered = null
  s.rzh!.all = { open: 3, decision_needed: 2, unmatched: 1, overdue: 1 }
  assert.deepEqual(openAbsetzungen(s), { count: 3, overdue: 1, allMonths: true, otherMonths: 0, otherMonthsOverdue: 0 })
  assert.equal(openAbsetzungen({ rzh: null }), null)
})

test("B1: the sidebar counts every month; older overdue Absetzungen still warn on the Übersicht", async () => {
  const { openAbsetzungen, allOpenAbsetzungen } = await import("./month-steps.ts")
  // November: 2 open (1 overdue). October: 3 still open (2 overdue).
  const s = baseSummary()
  s.rzh!.month = { ...s.rzh!.month, decision_needed: 1, unmatched: 1, overdue: 1 }
  s.rzh!.all = { open: 5, decision_needed: 4, unmatched: 1, overdue: 3 }
  // Step 2 and the tile: the month, plus the other months with their own 7-day count.
  assert.deepEqual(openAbsetzungen(s), { count: 2, overdue: 1, allMonths: false, otherMonths: 3, otherMonthsOverdue: 2 })
  assert.equal(deriveMonthOverview(s).steps[1].title, "2 Absetzungen offen")
  // The pill links to the all-months list: it counts what that list shows, red for any overdue one.
  assert.deepEqual(allOpenAbsetzungen(s), { count: 5, overdue: 3 })
  // No overdue in the month, but an old one elsewhere: the pill still turns red.
  s.rzh!.month.overdue = 0
  s.rzh!.all.overdue = 1
  assert.equal(allOpenAbsetzungen(s)!.overdue, 1)
  assert.equal(openAbsetzungen(s)!.otherMonthsOverdue, 1)
  assert.equal(allOpenAbsetzungen({ rzh: null }), null)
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
  assert.equal(o.steps[2].title, "1 nachgereichte Leistung zu entscheiden")
  assert.equal(o.next!.href, "/monatsabschluss?monat=112026#korrigieren")
  assert.equal(o.steps[2].href, "/monatsabschluss?monat=112026#korrigieren")
  const row = o.rows.find((r) => r.key === "unfinished-months")
  assert.equal(row?.title, "Oktober 2026 ist noch nicht abgeschlossen")
  assert.equal(row?.href, "/dashboard?monat=102026")
})

test("late blocks decided: step 3 is done only when none is open, and names what was decided", () => {
  const open = DASHBOARD_FIXTURES.D()
  open.corrections!.late_blocks_nachberechnung = 1
  const stillOpen = deriveMonthOverview(open)
  assert.equal(stillOpen.steps[2].state, "needs_attention")
  assert.ok(stillOpen.steps[2].details.some((d) => d.text === "1 Nachberechnung"))

  const decided = DASHBOARD_FIXTURES.D()
  decided.corrections!.late_blocks_held_back = 0
  decided.corrections!.late_blocks_nachberechnung = 2
  decided.corrections!.late_blocks_closed = 1
  const o = deriveMonthOverview(decided)
  assert.equal(o.steps[2].state, "done")
  assert.deepEqual(
    o.steps[2].details.map((d) => d.text).slice(-2),
    ["2 Nachberechnungen", "1 ohne Rechnung abgeschlossen"]
  )
})

test("E: issued invoices, failed issue is a blocker", () => {
  const ok = deriveMonthOverview(baseSummary())
  assert.equal(ok.steps[3].title, "58 Rechnungen ausgestellt · 3.104,70\u00a0€")
  assert.equal(ok.steps[3].details[0].text, "am 13.12.2026")

  const o = deriveMonthOverview(DASHBOARD_FIXTURES.E())
  assert.equal(o.steps[3].state, "needs_attention")
  assert.equal(o.next!.href, "/monatsabschluss?monat=112026#ausstellen")
  assert.equal(o.rows[0].tone, "danger")
})

test("E: new drafts after issuing put step 4 back to In Arbeit", () => {
  const s = baseSummary()
  s.corrections!.drafts = 3
  const o = deriveMonthOverview(s)
  assert.equal(o.steps[3].state, "in_progress")
  assert.equal(o.steps[3].details[0].text, "58 Rechnungen bereits ausgestellt")
  assert.equal(o.next?.step, "issue")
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
  // D1: done steps leave the list.
  assert.ok(o.rows.every((r) => !r.key.startsWith("step-")))

  const plain = deriveMonthOverview(baseSummary())
  assert.equal(plain.rows[0].href, undefined)
})

test("D1: a new month lists only step 1, not the steps that wait for the import", () => {
  const o = deriveMonthOverview(DASHBOARD_FIXTURES.A())
  const steps = o.rows.filter((r) => r.key.startsWith("step-")).map((r) => r.key)
  assert.deepEqual(steps, ["step-import"])
})

test("D1: open steps in order 1 → 4, done steps are not listed", () => {
  const o = deriveMonthOverview(DASHBOARD_FIXTURES.F())
  const steps = o.rows.filter((r) => r.key.startsWith("step-")).map((r) => r.key)
  assert.deepEqual(steps, ["step-rzh", "step-issue"])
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

test("H: Zu erledigen keeps one 'nicht verfügbar' row for the missing section and the other to-dos", () => {
  const o = deriveMonthOverview(DASHBOARD_FIXTURES.H())
  const rzh = o.rows.find((row) => row.key === "step-rzh")
  assert.ok(rzh, "the unavailable RZH step is listed")
  assert.equal(rzh.title, "Stand des RZH-Abgleichs nicht verfügbar")
  assert.equal(rzh.linkLabel, "Öffnen")
  assert.equal(o.rows.filter((row) => row.title.includes("nicht verfügbar")).length, 1)

  // Another open to-do (here: unsent invoices) still shows next to it.
  const withOther = deriveMonthOverview(DASHBOARD_FIXTURES.H(), { issuedNotSentThisMonth: 2 })
  assert.deepEqual(withOther.rows.map((row) => row.key), ["step-rzh", "issued-not-sent"])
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
  assert.equal(row.href, "/rechnungen?monat=112026&status=ausgestellt")
  assert.notEqual(o.steps[3].state, "needs_attention")

  s.invoices = { ...s.invoices!, pdf_outdated: 1 }
  assert.equal(deriveMonthOverview(s).rows.find((r) => r.key === "pdf-outdated")?.title, "1 PDF zeigt noch alte Beträge")
  s.invoices = { ...s.invoices!, pdf_outdated: 0 }
  assert.ok(!deriveMonthOverview(s).rows.some((r) => r.key === "pdf-outdated"))
})

test("Monat abschließen: last 12 months up to last month, never the current one (D4)", () => {
  const now = new Date(2026, 11, 17)
  const options = closingMonthOptions(now)
  assert.equal(options.length, 12)
  assert.equal(options[0], "112026")
  assert.equal(options[11], "122025")
  assert.ok(!options.includes("122026"))
  // January: December of the previous year.
  assert.equal(closingMonthOptions(new Date(2027, 0, 5))[0], "122026")
  assert.equal(resolveClosingMonth(null, now), "112026")
  assert.equal(resolveClosingMonth("122026", now), "112026") // current month
  assert.equal(resolveClosingMonth("012027", now), "112026") // future
  assert.equal(resolveClosingMonth("11/2026", now), "112026") // invalid
  assert.equal(resolveClosingMonth("092026", now), "092026")
  assert.equal(resolveClosingMonth("082024", now), "082024") // older deep link stays
})

test("closingHref keeps a valid month and the anchor", () => {
  assert.equal(closingHref("112026", "import"), "/monatsabschluss?monat=112026#import")
  assert.equal(closingHref("1126", "import"), "/monatsabschluss#import")
  assert.equal(closingHref(null), "/monatsabschluss")
})

test("step 1: uploaded but no Pflegekonto run yet", () => {
  const s = baseSummary()
  for (const mode of Object.values(s.import!.modes)) Object.assign(mode, { imported: false, committed: 0 })
  const o = deriveMonthOverview(s)
  assert.equal(o.steps[0].state, "in_progress")
  assert.equal(o.steps[0].title, "Abrechnungsdatei hochgeladen, noch nicht importiert")
  assert.equal(o.steps[0].details[0].text, "Hochgeladen am 12.12.2026")
})

test("C: the overdue Absetzungen are part of the open ones ('davon')", () => {
  const s = DASHBOARD_FIXTURES.C()
  s.rzh!.month.decision_needed = 1
  s.rzh!.month.overdue = 2
  const o = deriveMonthOverview(s)
  assert.equal(o.steps[1].title, "2 Absetzungen offen")
  assert.deepEqual(o.steps[1].details[0], { text: "davon 2 seit mehr als 7 Tagen", tone: "warning" })
})

test("Monat abschließen: hard dependencies (BR-3), file only, SGB XI only, drafts present", async () => {
  const { blockedBy, canLeaveStep, firstOpenStep } = await import("./month-steps.ts")
  const nothing = DASHBOARD_FIXTURES.A()
  assert.equal(blockedBy("import", nothing), null)
  assert.equal(blockedBy("rzh", nothing), "Nach dem Import")
  assert.equal(blockedBy("corrections", nothing), "Nach dem Import")
  assert.equal(blockedBy("issue", nothing), "Nach dem Import")
  assert.equal(firstOpenStep(deriveMonthOverview(nothing).steps, nothing), "import")

  // File uploaded, no Pflegekonto run: step 2 can be looked at, step 3 waits for step 1.
  const fileOnly = baseSummary()
  fileOnly.import!.modes = {
    sgbxi: { imported: false, committed: 0, duplicates: 0, failed_open: 0 },
    sgbv: { imported: false, committed: 0, duplicates: 0, failed_open: 0 },
    verhinderungspflege: { imported: false, committed: 0, duplicates: 0, failed_open: 0 },
    entleistung: { imported: false, committed: 0, duplicates: 0, failed_open: 0 },
  }
  fileOnly.invoices = { ...fileOnly.invoices!, issued: 0 }
  assert.equal(blockedBy("rzh", fileOnly), null)
  assert.equal(blockedBy("corrections", fileOnly), "Nach Schritt 1")
  assert.equal(blockedBy("issue", fileOnly), "Nach Schritt 3")
  assert.equal(canLeaveStep("import", fileOnly), false)

  // SGB XI run, Entlastungsleistung not yet: step 3 opens, "Weiter" under step 1 still waits.
  const sgbxiOnly = structuredClone(fileOnly)
  sgbxiOnly.import!.modes.sgbxi = { imported: true, committed: 12, duplicates: 0, failed_open: 0 }
  assert.equal(blockedBy("corrections", sgbxiOnly), null)
  assert.equal(canLeaveStep("import", sgbxiOnly), false)
  sgbxiOnly.import!.modes.entleistung = { imported: true, committed: 3, duplicates: 0, failed_open: 0 }
  assert.equal(canLeaveStep("import", sgbxiOnly), true)

  // Drafts present: step 4 opens even before anything was issued.
  const drafts = structuredClone(fileOnly)
  drafts.corrections = { ...drafts.corrections!, drafts: 4 }
  assert.equal(blockedBy("issue", drafts), null)
})

test("Monat abschließen: the first open step skips blocked and unavailable steps", async () => {
  const { firstOpenStep } = await import("./month-steps.ts")
  const s = DASHBOARD_FIXTURES.C()
  assert.equal(firstOpenStep(deriveMonthOverview(s).steps, s), "rzh")
  const steps = [
    { key: "import" as const, state: "done" as const },
    { key: "rzh" as const, state: "unavailable" as const },
    { key: "corrections" as const, state: "open" as const },
    { key: "issue" as const, state: "open" as const },
  ]
  assert.equal(firstOpenStep(steps, baseSummary()), "corrections")
  // Everything done: step 1.
  assert.equal(firstOpenStep(steps.map((x) => ({ ...x, state: "done" as const })), baseSummary()), "import")
})

// ---------- two RZH files of one month (Michael, 17 Dec 2026) ----------

const notRun = { imported: false, committed: 0, duplicates: 0, failed_open: 0 }

test("I: two files 173 + 41, both imported; the incomplete one is named in step 2", () => {
  const o = deriveMonthOverview(DASHBOARD_FIXTURES.I())
  assert.equal(o.steps[0].state, "done")
  assert.equal(o.steps[0].title, "2 Abrechnungsdateien importiert")
  assert.equal(o.steps[0].details[0].text, "214 Einträge übernommen am 12.12.2026")
  assert.equal(o.steps[1].state, "needs_attention")
  assert.equal(o.steps[1].title, "Abrechnung November Teil 2.pdf ausgewertet, einige Einträge prüfen Sie im RZH-Abgleich")
  assert.equal(o.next?.step, "rzh")
})

test("a further file that has not run opens step 1 again, by name", () => {
  const s = baseSummary()
  s.import!.files!.push(monthFile(FILE_2, "Abrechnung November Teil 2.pdf", { sgbxi: notRun, sgbv: notRun, verhinderungspflege: notRun, entleistung: notRun }))
  const o = deriveMonthOverview(s)
  assert.equal(o.steps[0].state, "in_progress")
  assert.equal(o.steps[0].title, "Abrechnung November Teil 2.pdf noch nicht importiert")
  assert.equal(o.next?.step, "import")
  // "Weiter" under step 1 waits for the further file's SGB XI and Entlastungsleistung.
  assert.equal(canLeaveStep("import", s), false)
  for (const mode of ["sgbxi", "entleistung"] as const) s.import!.files![1].modes[mode].imported = true
  assert.equal(canLeaveStep("import", s), true)
})

test("step 2 names each file by its RZH status", () => {
  const s = DASHBOARD_FIXTURES.I()
  s.import!.files![0].rzh_parse_status = "failed"
  s.import!.files![1].rzh_parse_status = null
  s.rzh!.month.files_needing_review = 1
  assert.deepEqual(
    rzhFileProblems(s).map((p) => [p.displayName, p.status]),
    [
      ["Abrechnung November Teil 1.pdf", "failed"],
      ["Abrechnung November Teil 2.pdf", "not_evaluated"],
    ]
  )
  const step = deriveMonthOverview(s).steps[1]
  assert.equal(step.state, "needs_attention")
  assert.equal(step.title, "2 Abrechnungsdateien prüfen")
  assert.deepEqual(step.details.map((d) => d.text), [
    "Abrechnung November Teil 1.pdf konnte nicht ausgewertet werden",
    "Abrechnung November Teil 2.pdf noch nicht ausgewertet",
  ])

  // One file still registered while the other was parsed: not "done" any more.
  const registered = DASHBOARD_FIXTURES.I()
  registered.import!.files![1].rzh_parse_status = "registered"
  registered.rzh!.month.files_needing_review = 0
  const r = deriveMonthOverview(registered).steps[1]
  assert.equal(r.state, "needs_attention")
  assert.equal(r.title, "Abrechnung November Teil 2.pdf noch nicht ausgewertet")

  // Absetzungen waiting: the file is a detail of the step.
  const waiting = DASHBOARD_FIXTURES.I()
  waiting.rzh!.month.decision_needed = 2
  const w = deriveMonthOverview(waiting).steps[1]
  assert.equal(w.title, "2 Absetzungen offen")
  assert.ok(w.details.some((d) => d.text.startsWith("Abrechnung November Teil 2.pdf ausgewertet")))

  // Every file parsed: nothing named.
  assert.deepEqual(rzhFileProblems(baseSummary()), [])
})

test("step 1: failures count over both files (failed_open_month), conflicts need attention", () => {
  const s = DASHBOARD_FIXTURES.I()
  // failed_open is the newest file's run only; the month count covers both files.
  s.import!.modes.sgbxi.failed_open = 1
  s.import!.modes.sgbxi.failed_open_month = 2
  let step = deriveMonthOverview(s).steps[0]
  assert.equal(step.state, "needs_attention")
  assert.equal(step.title, "2 Einträge nicht übernommen")

  const c = DASHBOARD_FIXTURES.I()
  c.import!.same_period_conflict_count = 1
  step = deriveMonthOverview(c).steps[0]
  assert.equal(step.state, "needs_attention")
  assert.equal(step.title, "1 Eintrag steht in beiden Dateien unterschiedlich")
  assert.equal(step.href, "/monatsabschluss?monat=112026#import")

  c.import!.modes.sgbv.failed_open_month = 1
  step = deriveMonthOverview(c).steps[0]
  assert.equal(step.title, "1 Eintrag nicht übernommen")
  assert.ok(step.details.some((d) => d.text === "1 Eintrag steht in beiden Dateien unterschiedlich" && d.tone === "warning"))
})
