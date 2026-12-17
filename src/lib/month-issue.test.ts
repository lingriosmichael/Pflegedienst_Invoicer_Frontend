// Run with `npm test` (node --test, Node ≥ 22.18 strips the types).
import { test } from "node:test"
import assert from "node:assert/strict"

import type { SgbxiInvoiceCandidate } from "./api"
import type { IssueRun } from "./month-issue.ts"
import { DASHBOARD_FIXTURES } from "./dashboard-fixtures.ts"
import { deriveMonthOverview } from "./month-steps.ts"
import {
  applyRetry,
  countAndTotal,
  draftCents,
  draftsHeadline,
  failedRowsFromDrafts,
  isMonthDone,
  issueButtonLabel,
  issueConfirmTitle,
  issueMessage,
  issueRetryNote,
  issueScope,
  lateBlocksNote,
  withNachberechnung,
  monthDoneLines,
  nextRun,
  resultRows,
  runThenRefresh,
  splitDrafts,
  totalCents,
} from "./month-issue.ts"

// Invented patients and amounts.
function candidate(id: string, overrides: Partial<SgbxiInvoiceCandidate> = {}): SgbxiInvoiceCandidate {
  return {
    billing_detail_id: id,
    patient_name: `Beispiel, ${id}`,
    care_event_id: `ce_${id}`,
    event_type: "SGBXI",
    service_period: "01.11.26 - 30.11.26",
    period_start_date: "01.11.26",
    period_end_date: "30.11.26",
    sum_total: 500,
    sum_covered: 0,
    investment_cost: 0,
    amount_owed: 0,
    invoice_number: null,
    invoice_total: 0,
    patient_pays: 0,
    service_packet_amount: 0,
    pdf_state: "none",
    locked: false,
    ...overrides,
  }
}

test("totals in cents: amount_cents wins, patient_pays rounds", () => {
  assert.equal(draftCents({ amount_cents: 54285, patient_pays: 1 }), 54285)
  assert.equal(draftCents({ patient_pays: 0.1 + 0.2 }), 30)
  assert.equal(totalCents([{ amount_cents: 54285, patient_pays: 0 }, { patient_pays: 4269.55 }]), 481240)
  assert.equal(countAndTotal(54, 481240), "54 Rechnungen · 4.812,40\u00a0€")
  assert.equal(countAndTotal(1, 4000), "1 Rechnung · 40,00\u00a0€")
})

test("drafts headline: count, month, new ones", () => {
  assert.equal(draftsHeadline(54, "112026", 3), "54 Rechnungsentwürfe für November 2026 (davon 3 neu)")
  assert.equal(draftsHeadline(54, "112026", 0), "54 Rechnungsentwürfe für November 2026")
  assert.equal(draftsHeadline(1, "012027", null), "1 Rechnungsentwurf für Januar 2027")
})

test("drafts split into first issue and failed issues (number kept)", () => {
  const rows = [
    candidate("a"),
    candidate("b", { invoice_number: 900041, issue_failed: true }),
    candidate("c", { invoice_number: 900042 }), // older backend without issue_failed
  ]
  const { fresh, failed } = splitDrafts(rows)
  assert.deepEqual(fresh.map((c) => c.billing_detail_id), ["a"])
  assert.deepEqual(failed.map((c) => c.billing_detail_id), ["b", "c"])
  const failedRows = failedRowsFromDrafts(rows)
  assert.deepEqual(failedRows.map((r) => [r.invoice_number, r.state]), [[900041, "failed"], [900042, "failed"]])
})

test("issue button and confirm title (A4); after a late import 'weitere'", () => {
  assert.equal(issueButtonLabel(54, 0), "54 Rechnungen ausstellen")
  assert.equal(issueButtonLabel(1, 0), "1 Rechnung ausstellen")
  assert.equal(issueButtonLabel(3, 54), "3 weitere Rechnungen ausstellen")
  assert.equal(issueConfirmTitle(54, 0), "54 Rechnungen ausstellen?")
})

test("result rows of a run: by number, failed rows marked (acceptance 4)", () => {
  const rows = resultRows({
    issued: [
      { billing_detail_id: "b2", invoice_number: 900034, patient_name: "Beispiel, Erika", amount_cents: 54285 },
      { billing_detail_id: "b1", invoice_number: 900033, patient_name: "Erfunden, Gerhard", amount_cents: 12000 },
    ],
    failed_rows: [{ billing_detail_id: "b3", invoice_number: 900035, patient_name: "Demo, Ingrid", amount_cents: 4000 }],
  })
  assert.deepEqual(rows.map((r) => [r.invoice_number, r.state]), [[900033, "issued"], [900034, "issued"], [900035, "failed"]])
  // A row whose numbering failed has no number and goes last.
  const noNumber = resultRows({ issued: [], failed_rows: [{ billing_detail_id: "x", invoice_number: null, patient_name: "A", amount_cents: 1 }, ...[{ billing_detail_id: "y", invoice_number: 900001, patient_name: "B", amount_cents: 1 }]] })
  assert.deepEqual(noNumber.map((r) => r.billing_detail_id), ["y", "x"])
})

test("retry keeps the number and flips one row", () => {
  const rows = resultRows({
    issued: [{ billing_detail_id: "a", invoice_number: 900033, patient_name: "A", amount_cents: 100 }],
    failed_rows: [{ billing_detail_id: "b", invoice_number: 900034, patient_name: "B", amount_cents: 200 }],
  })
  const ok = applyRetry(rows, "b", { ok: true, invoiceNumber: null })
  assert.deepEqual(ok.map((r) => [r.invoice_number, r.state]), [[900033, "issued"], [900034, "issued"]])
  const again = applyRetry(rows, "b", { ok: false })
  assert.equal(again[1].state, "failed")
  assert.equal(again[1].invoice_number, 900034)
})

test("issue message pattern (glossary §8)", () => {
  assert.equal(issueMessage(54, 0), "54 Rechnungen ausgestellt.")
  assert.equal(
    issueMessage(52, 2),
    "52 Rechnungen ausgestellt, 2 nicht. Sie können die fehlenden erneut ausstellen; die Rechnungsnummern bleiben erhalten."
  )
  assert.equal(
    issueMessage(7, 1),
    "7 Rechnungen ausgestellt, 1 nicht. Sie können sie erneut ausstellen; die Rechnungsnummer bleibt erhalten."
  )
  assert.equal(
    issueMessage(0, 2),
    "2 Rechnungen konnten nicht ausgestellt werden. Sie können die fehlenden erneut ausstellen; die Rechnungsnummern bleiben erhalten."
  )
  assert.equal(issueMessage(0, 1), "Die Rechnung konnte nicht ausgestellt werden. Sie können sie erneut ausstellen; die Rechnungsnummer bleibt erhalten.")
})

test("late blocks note", () => {
  assert.equal(lateBlocksNote(1), "1 nachgereichte Leistung ist nicht enthalten.")
  assert.equal(lateBlocksNote(3), "3 nachgereichte Leistungen sind nicht enthalten.")
})

test("D5: erledigt = steps 1, 3, 4 done; open Absetzungen do not block", () => {
  assert.equal(isMonthDone([
    { key: "import", state: "done" },
    { key: "rzh", state: "needs_attention" },
    { key: "corrections", state: "done" },
    { key: "issue", state: "done" },
  ]), true)
  assert.equal(isMonthDone([
    { key: "import", state: "done" },
    { key: "rzh", state: "done" },
    { key: "corrections", state: "done" },
    { key: "issue", state: "in_progress" },
  ]), false)
  // State E (all issued) from the shared fixtures.
  for (const key of Object.keys(DASHBOARD_FIXTURES) as (keyof typeof DASHBOARD_FIXTURES)[]) {
    const overview = deriveMonthOverview(DASHBOARD_FIXTURES[key]())
    const expected = ["import", "corrections", "issue"].every((k) => overview.steps.find((s) => s.key === k)?.state === "done")
    assert.equal(isMonthDone(overview.steps), expected, `fixture ${key}`)
  }
})

test("done panel text (acceptance 5)", () => {
  const lines = monthDoneLines({
    month: "092026",
    invoices: {
      issued: 54,
      issued_total_cents: 481240,
      last_issued_at: "2026-12-16T09:14:00+01:00",
      issue_failed: 0,
      entlastung_confirmed_ready: 0,
    },
  })
  assert.equal(lines.title, "September 2026 ist erledigt.")
  assert.equal(lines.detail, "54 Rechnungen ausgestellt am 16.12.2026 · 4.812,40\u00a0€")
  assert.equal(monthDoneLines({ month: "092026", invoices: null }).detail, "Für diesen Monat war keine Rechnung nötig.")
})

test("Übersicht links land on steps 3 and 4 of Monat abschließen", () => {
  const overview = deriveMonthOverview(DASHBOARD_FIXTURES.D())
  assert.equal(overview.steps[2].href, "/monatsabschluss?monat=112026#korrigieren")
  assert.equal(overview.steps[3].href, "/monatsabschluss?monat=112026#ausstellen")
})

test("confirm counts and totals what issue-all renders: new drafts and failed issues", () => {
  // A late import adds 3 drafts to a month with 2 failed issues from an earlier run.
  const candidates = [
    candidate("a", { amount_cents: 10000 }),
    candidate("b", { amount_cents: 12000 }),
    candidate("c", { amount_cents: 20000 }),
    candidate("d", { invoice_number: 900041, issue_failed: true, amount_cents: 5000 }),
    candidate("e", { invoice_number: 900042, issue_failed: true, amount_cents: 7550 }),
  ]
  const scope = issueScope(candidates)
  assert.deepEqual(scope, { count: 5, cents: 54550, fresh: 3, retried: 2 })
  assert.equal(issueConfirmTitle(scope.count, 8), "5 weitere Rechnungen ausstellen?")
  assert.equal(countAndTotal(scope.count, scope.cents), "5 Rechnungen · 545,50\u00a0€")
  assert.equal(
    issueRetryNote(scope.retried),
    "Davon werden 2 fehlgeschlagene Rechnungen erneut ausgestellt; ihre Rechnungsnummern bleiben erhalten."
  )
  assert.equal(
    issueRetryNote(1),
    "Davon wird 1 fehlgeschlagene Rechnung erneut ausgestellt; ihre Rechnungsnummer bleibt erhalten."
  )
  // Without failed issues nothing changes.
  const onlyNew = issueScope(candidates.slice(0, 3))
  assert.deepEqual(onlyNew, { count: 3, cents: 42000, fresh: 3, retried: 0 })
  assert.equal(issueRetryNote(onlyNew.retried), null)
})

test("a run that issued and failed nothing keeps the earlier run's rows", () => {
  const first: IssueRun = {
    rows: resultRows({
      issued: [{ billing_detail_id: "a", invoice_number: 900050, patient_name: "Beispiel, a", amount_cents: 10000 }],
      failed_rows: [],
    }),
    issued: 1,
    failed: 0,
  }
  const empty: IssueRun = { rows: [], issued: 0, failed: 0 }
  assert.equal(nextRun(first, empty), first)
  assert.equal(nextRun(null, empty), empty)
  const second: IssueRun = { ...first, issued: 2 }
  assert.equal(nextRun(first, second), second)
})

test("the issue button stays busy until the lists are refreshed", async () => {
  const events: string[] = []
  const setBusy = (busy: boolean) => events.push(busy ? "busy" : "idle")
  await runThenRefresh(
    setBusy,
    async () => {
      events.push("issue")
    },
    async () => {
      await new Promise((resolve) => setTimeout(resolve, 5))
      events.push("refreshed")
    }
  )
  assert.deepEqual(events, ["busy", "issue", "refreshed", "idle"])

  // A failing refresh still clears busy and does not throw.
  events.length = 0
  await runThenRefresh(setBusy, async () => {}, async () => {
    throw new Error("network")
  })
  assert.deepEqual(events, ["busy", "idle"])
})

test("done panel names cancelled invoices, which are no longer in 'issued' (backend PR 14)", () => {
  const base = { issued_total_cents: 481240, last_issued_at: "2026-12-16T09:14:00+01:00", issue_failed: 0, entlastung_confirmed_ready: 0 }
  assert.equal(
    monthDoneLines({ month: "092026", invoices: { ...base, issued: 54, cancelled: 1, cancelled_total_cents: 31240 } }).detail,
    "54 Rechnungen ausgestellt am 16.12.2026 · 4.812,40\u00a0€ · 1 storniert"
  )
  assert.equal(
    monthDoneLines({ month: "092026", invoices: { ...base, issued: 0, issued_total_cents: 0, cancelled: 2 } }).detail,
    "Keine gültige Rechnung · 2 storniert"
  )
})

test("issue-all rows get the Nachberechnung marker of the draft they came from", () => {
  const marker = {
    service_month: "082026",
    service_month_label: "August 2026",
    reference_billing_detail_id: "bd_regular",
    reference_invoice_number: 4711,
    reference_invoice_date: "03.09.2026",
    kassenanteil_cents: 30000,
    rzh_kassenanteil_cents: 35170,
  }
  const rows = [
    { billing_detail_id: "bd_nb", invoice_number: 4800, patient_name: "Muster, Hans", amount_cents: 7280, state: "issued" as const },
    { billing_detail_id: "bd_other", invoice_number: 4801, patient_name: "Beispiel, Erika", amount_cents: 1000, state: "issued" as const },
  ]
  const out = withNachberechnung(rows, [
    { billing_detail_id: "bd_nb", nachberechnung: marker },
    { billing_detail_id: "bd_other", nachberechnung: null },
  ])
  assert.deepEqual(out[0].nachberechnung, marker)
  assert.equal(out[1].nachberechnung, undefined)
})
