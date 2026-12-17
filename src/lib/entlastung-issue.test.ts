// Run with `npm test` (node --test, Node ≥ 22.18 strips the types). Synthetic names only.
import { test } from "node:test"
import assert from "node:assert/strict"

import type { EntlastungIssueRow } from "./api"
import {
  confirmTexts,
  draftBadges,
  failedLabel,
  invoiceListHref,
  mergeRun,
  openDrafts,
  runLines,
  skippedNote,
} from "./entlastung-issue.ts"

const row = (id: string, extra: Partial<EntlastungIssueRow> = {}): EntlastungIssueRow => ({
  billing_detail_id: id,
  invoice_number: null,
  patient_name: "Beispiel, Erika",
  leistungsmonat: "082026",
  amount_cents: 3150,
  list_month: "112026",
  ...extra,
})
const empty = { issued: [], failed_rows: [], skipped_rows: [] }

test("failed label shows the number only when there is one (review nit)", () => {
  assert.equal(failedLabel(900032), "Ausstellung fehlgeschlagen · Nr. 900032")
  assert.equal(failedLabel(null), "Ausstellung fehlgeschlagen")
  assert.equal(failedLabel(undefined), "Ausstellung fehlgeschlagen")
})

test("draft badges: Direktzahlung, korrigierte Rechnung, failed issue", () => {
  const base = { reason_code: null, correction_of: null, issue_failed: false, invoice_number: null }
  assert.deepEqual(draftBadges(base), [])
  assert.deepEqual(
    draftBadges({ reason_code: "DIRECT_PAYMENT", correction_of: "bd-old", issue_failed: true, invoice_number: 900040 }).map((b) => b.label),
    ["Direktzahlung", "Korrigierte Rechnung", "Ausstellung fehlgeschlagen · Nr. 900040"]
  )
  assert.deepEqual(draftBadges({ ...base, reason_code: "LIMIT_EXCEEDED" }), [])
  assert.deepEqual(draftBadges({ ...base, issue_failed: true }).map((b) => b.label), ["Ausstellung fehlgeschlagen"])
})

test("confirm dialog: the button as a question, singular and plural", () => {
  assert.deepEqual(confirmTexts(3), { title: "3 Rechnungen ausstellen?", body: "Jede erhält eine feste Rechnungsnummer." })
  assert.deepEqual(confirmTexts(1), { title: "1 Rechnung ausstellen?", body: "Sie erhält eine feste Rechnungsnummer." })
})

test("a run lists issued and failed rows by number; counts come from the arrays", () => {
  const run = mergeRun(null, {
    issued: [row("b", { invoice_number: 900033, amount_cents: 6300 }), row("a", { invoice_number: 900032 })],
    failed_rows: [row("c", { invoice_number: null, reason_code: "render_failed", reason: "Das PDF konnte nicht erstellt werden." })],
    skipped_rows: [row("d", { reason_code: "not_ready" }), row("e", { reason_code: "issued_meanwhile" })],
  })
  assert.deepEqual(run.rows.map((r) => [r.billing_detail_id, r.state]), [["a", "issued"], ["b", "issued"], ["c", "failed"]])
  assert.equal(run.rows[2].reason, "Das PDF konnte nicht erstellt werden.")
  assert.equal(run.rows[0].reason, null)
  assert.equal(run.skipped, 2)
  assert.deepEqual(runLines(run), ["2 Rechnungen ausgestellt · 94,50\u00a0€", "1 Rechnung konnte nicht ausgestellt werden."])
})

test("Erneut ausstellen replaces the failed row; the number stays", () => {
  const first = mergeRun(null, {
    ...empty,
    issued: [row("a", { invoice_number: 900032 })],
    failed_rows: [row("c", { invoice_number: 900033, reason: "x" })],
  })
  const again = mergeRun(first, { ...empty, failed_rows: [row("c", { invoice_number: 900033, reason: "y" })] }, { retry: true })
  assert.deepEqual(again.rows.map((r) => [r.billing_detail_id, r.state, r.failedAgain]), [["a", "issued", false], ["c", "failed", true]])
  assert.equal(again.rows[1].reason, "y")
  const done = mergeRun(again, { ...empty, issued: [row("c", { invoice_number: 900033 })] }, { retry: true })
  assert.deepEqual(done.rows.map((r) => [r.billing_detail_id, r.state, r.invoice_number]), [["a", "issued", 900032], ["c", "issued", 900033]])
  assert.deepEqual(runLines(done), ["2 Rechnungen ausgestellt · 63,00\u00a0€"])
  assert.equal(done.skipped, 0)
})

test("a retried row issued elsewhere meanwhile leaves the list and is counted as skipped", () => {
  const first = mergeRun(null, { ...empty, failed_rows: [row("c", { invoice_number: 900033 })] })
  const after = mergeRun(first, { ...empty, skipped_rows: [row("c", { reason_code: "issued_meanwhile" })] }, { retry: true })
  assert.deepEqual(after.rows, [])
  assert.equal(after.skipped, 1)
  assert.deepEqual(runLines(after), [])
})

test("failed rows on screen are not listed again above the button", () => {
  const run = mergeRun(null, { ...empty, issued: [row("a", { invoice_number: 1 })], failed_rows: [row("c")] })
  const candidates = [{ billing_detail_id: "c" }, { billing_detail_id: "d" }]
  assert.deepEqual(openDrafts(candidates, run), [{ billing_detail_id: "d" }])
  assert.deepEqual(openDrafts(candidates, null), candidates)
})

test("skipped note", () => {
  assert.equal(skippedNote(0), null)
  assert.equal(skippedNote(1), "1 Rechnung war bereits anderweitig ausgestellt oder ist nicht mehr frei.")
  assert.equal(skippedNote(2), "2 Rechnungen waren bereits anderweitig ausgestellt oder sind nicht mehr frei.")
})

test("invoice list link: list month of the issued rows, else the month worked on", () => {
  assert.equal(invoiceListHref(null, "112026"), "/rechnungen?monat=112026")
  const run = mergeRun(null, { ...empty, issued: [row("a", { invoice_number: 1, list_month: "102026" })] })
  assert.equal(invoiceListHref(run, "112026"), "/rechnungen?monat=102026")
  const noMonth = mergeRun(null, { ...empty, issued: [row("a", { invoice_number: 1, list_month: null })] })
  assert.equal(invoiceListHref(noMonth, "112026"), "/rechnungen?monat=112026")
})
