// Run with `npm test`. Synthetic counts only.
import { test } from "node:test"
import assert from "node:assert/strict"

import { baseSummary } from "./dashboard-fixtures.ts"
import {
  accountRows,
  currentFileFromSummary,
  fileProblem,
  formatFileSize,
  importErrorText,
  importResultLine,
} from "./import-step.ts"

const JOB_A = "a".repeat(64)
const JOB_B = "b".repeat(64)

function summaryWithJob() {
  const s = baseSummary()
  s.import!.import_id = JOB_A
  s.import!.display_name = "Abrechnung November.pdf"
  for (const mode of Object.values(s.import!.modes)) mode.import_id = JOB_A
  return s
}

test("rows: one per Pflegekonto in import order, counts from the summary", () => {
  const s = summaryWithJob()
  s.import!.modes.sgbxi.duplicates = 2
  const rows = accountRows(s, JOB_A, {})
  assert.deepEqual(rows.map((r) => r.mode), ["sgbxi", "sgbv", "verhinderungspflege", "entleistung"])
  assert.equal(rows[0].label, "SGB\u00a0XI")
  assert.equal(rows[1].label, "SGB\u00a0V (Pflegekonto 4092)")
  assert.deepEqual(rows[0].parts, [{ text: "58 übernommen, 2 bereits vorhanden" }])
  assert.equal(rows[0].tone, "success")
  assert.ok(rows.every((r) => !r.pending))
})

test("rows: failed sections are danger with the job for the failures list", () => {
  const s = summaryWithJob()
  s.import!.modes.sgbv = { imported: true, committed: 10, duplicates: 0, failed_open: 2, import_id: JOB_A }
  const row = accountRows(s, JOB_A, {})[1]
  assert.equal(row.tone, "danger")
  assert.equal(row.failedOpen, 2)
  assert.equal(row.importId, JOB_A)
  assert.deepEqual(row.parts[1], { text: "2 nicht übernommen", tone: "danger" })
})

test("rows: not run yet, or run on another file, is pending", () => {
  const s = summaryWithJob()
  s.import!.modes.entleistung = { imported: false, committed: 0, duplicates: 0, failed_open: 0, import_id: null }
  let rows = accountRows(s, JOB_A, {})
  assert.equal(rows[3].pending, true)
  assert.deepEqual(rows[3].parts, [{ text: "Noch nicht importiert" }])

  // "Andere Datei verwenden": a new job B for the month, nothing run on it yet.
  rows = accountRows(summaryWithJob(), JOB_B, {})
  assert.ok(rows.every((r) => r.pending && r.failedOpen === 0 && r.importId === null))
})

test("rows: live status while running, errors per account", () => {
  const rows = accountRows(summaryWithJob(), JOB_A, {
    sgbxi: { status: "running" },
    sgbv: { status: "queued" },
    entleistung: { status: "error", message: "x" },
  })
  assert.equal(rows[0].parts[0].text, "Wird importiert …")
  assert.equal(rows[1].parts[0].text, "Wartet …")
  assert.equal(rows[3].tone, "danger")
  assert.equal(rows[3].error, "x")
})

test("current file after a reload comes from the summary", () => {
  assert.equal(currentFileFromSummary(baseSummary()), null)
  const file = currentFileFromSummary(summaryWithJob())
  assert.deepEqual(file, { importId: JOB_A, fileName: "RZH_11_2026.pdf", displayName: "Abrechnung November.pdf", size: null })
})

test("result line: date, committed and duplicates", () => {
  const s = summaryWithJob()
  s.import!.modes.sgbxi.duplicates = 2
  assert.equal(importResultLine(s), "Importiert am 12.12.2026: 104 übernommen, 2 bereits vorhanden")
  const empty = baseSummary()
  empty.import!.last_import_at = null
  assert.equal(importResultLine(empty), null)
})

test("file checks and sizes", () => {
  assert.equal(fileProblem({ name: "a.PDF", size: 1000 }), null)
  assert.match(fileProblem({ name: "a.docx", size: 1000 })!, /PDF-Datei/)
  assert.match(fileProblem({ name: "a.pdf", size: 51 * 1024 * 1024 })!, /50 MB/)
  assert.equal(formatFileSize(2.4 * 1024 * 1024), "2,4\u00a0MB")
  assert.equal(formatFileSize(830 * 1024), "830\u00a0KB")
})

test("errors are German and never the raw backend text", () => {
  assert.match(importErrorText({ status: 409 }, "process"), /Andere Datei verwenden/)
  assert.match(importErrorText({ status: 413 }, "upload"), /50 MB/)
  assert.match(importErrorText(new Error("Import identity does not match"), "process"), /Systembetreuung/)
})
