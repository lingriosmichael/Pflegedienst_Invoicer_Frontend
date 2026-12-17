// Run with `npm test`. Synthetic counts only.
import { test } from "node:test"
import assert from "node:assert/strict"

import { DASHBOARD_FIXTURES, FILE_1, FILE_2, baseSummary, monthFile } from "./dashboard-fixtures.ts"
import {
  accountRows,
  closeFailureRefusal,
  closedFailureToast,
  committedText,
  fileCountText,
  fileProblem,
  filesLine,
  formatFileSize,
  importErrorText,
  importResultLine,
  pendingRuns,
  queueRuns,
  retryAction,
  runsForFile,
} from "./import-step.ts"
import { monthFiles } from "./month-files.ts"

const notRun = { imported: false, committed: 0, duplicates: 0, failed_open: 0 }

/** Two files; the second one was uploaded ("Weitere Datei hochladen") and has not run yet. */
function secondFileUploaded() {
  const s = baseSummary()
  const modes = s.import!.modes
  s.import!.files!.push(
    monthFile(FILE_2, "Abrechnung November Teil 2.pdf", { sgbxi: notRun, sgbv: notRun, verhinderungspflege: notRun, entleistung: notRun }, { rzh: "parsed" })
  )
  s.import!.file_count = 2
  return { s, modes }
}

test("rows: one per Pflegekonto in import order, month totals from the summary", () => {
  const s = baseSummary()
  s.import!.modes.sgbxi.duplicates = 2
  const rows = accountRows(s, {})
  assert.deepEqual(rows.map((r) => r.mode), ["sgbxi", "sgbv", "verhinderungspflege", "entleistung"])
  assert.equal(rows[0].label, "SGB\u00a0XI")
  assert.equal(rows[1].label, "SGB\u00a0V (Pflegekonto 4092)")
  assert.deepEqual(rows[0].parts, [{ text: "58 übernommen, davon 2 schon vorher vorhanden" }])
  assert.equal(rows[0].tone, "success")
  assert.ok(rows.every((r) => !r.pending))
})

test("rows: failed sections are danger, with each file that has them", () => {
  const s = baseSummary()
  s.import!.modes.sgbv = { imported: true, committed: 10, duplicates: 0, failed_open: 2 }
  s.import!.files![0].modes.sgbv.failed_open = 2
  const row = accountRows(s, {})[1]
  assert.equal(row.tone, "danger")
  assert.equal(row.failedOpen, 2)
  assert.deepEqual(row.failureFiles, [{ importId: FILE_1, displayName: "Abrechnung November.pdf", failedOpen: 2, error: null }])
  assert.deepEqual(row.parts[1], { text: "2 nicht übernommen", tone: "danger" })
})

test("rows: failures of both files are listed per file, each with its own import id", () => {
  const s = DASHBOARD_FIXTURES.I()
  s.import!.modes.sgbxi.failed_open = 2
  s.import!.files![0].modes.sgbxi.failed_open = 1
  s.import!.files![1].modes.sgbxi.failed_open = 1
  const row = accountRows(s, {})[0]
  assert.equal(row.failedOpen, 2)
  assert.deepEqual(
    row.failureFiles.map((f) => [f.importId, f.displayName, f.failedOpen]),
    [
      [FILE_1, "Abrechnung November Teil 1.pdf", 1],
      [FILE_2, "Abrechnung November Teil 2.pdf", 1],
    ]
  )
})

test("rows: not run yet is pending", () => {
  const s = baseSummary()
  s.import!.modes.entleistung = { ...notRun }
  s.import!.files![0].modes.entleistung.imported = false
  const rows = accountRows(s, {})
  assert.equal(rows[3].pending, true)
  assert.deepEqual(rows[3].parts, [{ text: "Noch nicht importiert" }])
})

test("rows: a further file that has not run keeps the month counts and makes every account pending", () => {
  const { s } = secondFileUploaded()
  const rows = accountRows(s, {})
  assert.ok(rows.every((r) => r.pending))
  // What the first file stored stays visible; no "mit der neuen Datei noch nicht importiert" any more.
  assert.deepEqual(rows[0].parts, [{ text: "58 übernommen" }])
  assert.equal(rows[0].tone, "neutral")
  assert.ok(!rows.some((r) => r.parts.some((p) => p.text.includes("neuen Datei"))))
})

test("pending runs: every (account, file) not run yet, Entlastungsleistung last, each with its file's import id", () => {
  const { s } = secondFileUploaded()
  s.import!.files![0].modes.verhinderungspflege.imported = false
  const work = pendingRuns(monthFiles(s))
  assert.deepEqual(
    work.map((w) => `${w.mode}:${w.importId === FILE_1 ? 1 : 2}`),
    ["sgbxi:2", "sgbv:2", "verhinderungspflege:1", "verhinderungspflege:2", "entleistung:2"]
  )
  assert.equal(work[0].fileName, s.import!.files![1].file_name)
  // One account only ("Erneut versuchen" after a failed run).
  assert.deepEqual(pendingRuns(monthFiles(s), ["entleistung"]).map((w) => w.importId), [FILE_2])
  // Nothing open: nothing to run.
  assert.deepEqual(pendingRuns(monthFiles(baseSummary())), [])
})

test("a file just uploaded runs all four accounts on its own import id", () => {
  const work = runsForFile({ importId: FILE_2, fileName: "stored.pdf" })
  assert.deepEqual(work.map((w) => w.mode), ["sgbxi", "sgbv", "verhinderungspflege", "entleistung"])
  assert.ok(work.every((w) => w.importId === FILE_2 && w.fileName === "stored.pdf"))
})

test("rows: live status while running, errors per account", () => {
  const rows = accountRows(baseSummary(), {
    sgbxi: { status: "running" },
    sgbv: { status: "queued" },
    entleistung: { status: "error", message: "x", importIds: [FILE_2] },
  })
  assert.equal(rows[0].parts[0].text, "Wird importiert …")
  assert.equal(rows[1].parts[0].text, "Wartet …")
  assert.equal(rows[3].tone, "danger")
  assert.equal(rows[3].error, "x")
})

test("counts: stored and known entries never read as if they added up", () => {
  assert.equal(committedText(60, 0), "60 übernommen")
  assert.equal(committedText(60, 2), "60 übernommen, davon 2 schon vorher vorhanden")
  assert.equal(committedText(58, 58), "58 übernommen (alle schon vorher vorhanden)")
  // Known entries are never more than stored ones.
  assert.equal(committedText(58, 60), "58 übernommen (alle schon vorher vorhanden)")
  assert.equal(committedText(1234, 0), "1.234 übernommen")
})

test("counts: the same file again with only known entries is not shown as double", () => {
  const s = baseSummary()
  s.import!.modes.sgbxi = { imported: true, committed: 58, duplicates: 58, failed_open: 0 }
  const row = accountRows(s, {})[0]
  assert.deepEqual(row.parts, [{ text: "58 übernommen (alle schon vorher vorhanden)" }])

  // Step line over all accounts: 58 + 12 + 3 + 31 stored, 58 of them known.
  assert.equal(importResultLine(s), "Importiert am 12.12.2026: 104 übernommen, davon 58 schon vorher vorhanden")
  for (const mode of Object.values(s.import!.modes)) mode.duplicates = mode.committed
  assert.equal(importResultLine(s), "Importiert am 12.12.2026: 104 übernommen (alle schon vorher vorhanden)")
})

test("files: each file with its display name and what it brought in", () => {
  const s = DASHBOARD_FIXTURES.I()
  const files = monthFiles(s)
  assert.deepEqual(files.map((f) => f.displayName), ["Abrechnung November Teil 1.pdf", "Abrechnung November Teil 2.pdf"])
  assert.deepEqual(files.map(fileCountText), ["173 übernommen", "41 übernommen"])

  const { s: uploaded } = secondFileUploaded()
  assert.equal(fileCountText(monthFiles(uploaded)[1]), "Noch nicht importiert")

  // A file whose sections were all stored by the other file already.
  const overlap = monthFiles(s)[1]
  overlap.committed = 0
  overlap.modes.sgbxi.duplicates = 7
  assert.equal(fileCountText(overlap), "keine neuen Einträge, 7 schon vorher vorhanden")
  // Not attributable (older imports): no per-file count.
  overlap.committed = null
  assert.equal(fileCountText(overlap), null)
})

test("files line: '2 Dateien · 173 + 41 übernommen', the month total when a count is unknown", () => {
  const s = DASHBOARD_FIXTURES.I()
  assert.equal(filesLine(s), "2 Dateien · 173 + 41 übernommen")
  assert.equal(importResultLine(s), "Importiert am 12.12.2026: 2 Dateien · 173 + 41 übernommen")
  s.import!.files![0].committed = null
  assert.equal(filesLine(s), "2 Dateien · 214 übernommen")
  s.import!.modes.sgbxi.failed_open = 1
  assert.equal(importResultLine(s), "Importiert am 12.12.2026: 2 Dateien · 214 übernommen · 1 nicht übernommen")
  // One file: no files line, the usual result line.
  assert.equal(filesLine(baseSummary()), null)
})

test("files: without import.files (backend before PR 13) the newest job is the one file", () => {
  const s = baseSummary()
  delete s.import!.files
  delete s.import!.file_count
  const files = monthFiles(s)
  assert.equal(files.length, 1)
  assert.equal(files[0].importId, FILE_1)
  assert.equal(files[0].displayName, "Abrechnung November.pdf")
  assert.equal(files[0].committed, 104)
  assert.ok(accountRows(s, {}).every((r) => !r.pending))
  // No import at all: no file.
  assert.deepEqual(monthFiles(DASHBOARD_FIXTURES.A()), [])
})

test("runs: a retry on one account keeps the other accounts' errors", () => {
  const before = {
    sgbv: { status: "error" as const, message: "SGB V fehlgeschlagen" },
    entleistung: { status: "error" as const, message: "Entlastung fehlgeschlagen" },
  }
  const after = queueRuns(before, ["sgbv"])
  assert.deepEqual(after, {
    sgbv: { status: "queued" },
    entleistung: { status: "error", message: "Entlastung fehlgeschlagen" },
  })
  // The previous state is not changed in place (React state).
  assert.equal(before.sgbv.status, "error")

  const rows = accountRows(baseSummary(), after)
  assert.equal(rows[3].error, "Entlastung fehlgeschlagen")
  assert.equal(rows[3].tone, "danger")
})

test("result line: date, committed and duplicates", () => {
  const s = baseSummary()
  s.import!.modes.sgbxi.duplicates = 2
  assert.equal(importResultLine(s), "Importiert am 12.12.2026: 104 übernommen, davon 2 schon vorher vorhanden")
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
  assert.match(importErrorText({ status: 409 }, "process"), /Weitere Datei hochladen/)
  assert.match(importErrorText({ status: 413 }, "upload"), /50 MB/)
  assert.match(importErrorText(new Error("Import identity does not match"), "process"), /Systembetreuung/)
})

test("rows: the month count of failures (failed_open_month) wins over the newest file's", () => {
  const s = DASHBOARD_FIXTURES.I()
  s.import!.modes.sgbxi.failed_open = 1
  s.import!.modes.sgbxi.failed_open_month = 2
  s.import!.files![0].modes.sgbxi.failed_open = 1
  s.import!.files![1].modes.sgbxi.failed_open = 1
  const row = accountRows(s, {})[0]
  assert.equal(row.failedOpen, 2)
  assert.deepEqual(row.parts[1], { text: "2 nicht übernommen", tone: "danger" })
  assert.equal(row.failureFiles.length, 2)
  assert.match(importResultLine(s)!, /· 2 nicht übernommen$/)
})

test("retry: a failed 'Erneut versuchen' on a file's failures keeps its list and retries that file again (review PR 15, B1)", () => {
  const s = DASHBOARD_FIXTURES.I()
  s.import!.modes.sgbxi.failed_open = 2
  s.import!.files![0].modes.sgbxi.failed_open = 1
  s.import!.files![1].modes.sgbxi.failed_open = 1
  const run = { status: "error" as const, message: "Das hat nicht geklappt.", retryFailedId: FILE_2 }
  const row = accountRows(s, { sgbxi: run })[0]
  // No row error, so the failure lists and their buttons stay; the message stands at the file that failed.
  assert.equal(row.error, null)
  assert.deepEqual(
    row.failureFiles.map((f) => [f.importId, f.error]),
    [
      [FILE_1, null],
      [FILE_2, "Das hat nicht geklappt."],
    ]
  )
  assert.equal(row.tone, "danger")
  assert.deepEqual(row.parts[1], { text: "2 nicht übernommen", tone: "danger" })
  // Every file has run every account, so nothing is pending: the retry must not depend on that.
  const files = monthFiles(s)
  assert.deepEqual(pendingRuns(files, ["sgbxi"]), [])
  assert.deepEqual(retryAction(run, "sgbxi", files), { kind: "retry-failed", importId: FILE_2 })
})

test("retry: a failed retry whose file has no listed failures any more shows at the row and still retries that file", () => {
  const s = DASHBOARD_FIXTURES.I()
  const run = { status: "error" as const, message: "Das hat nicht geklappt.", retryFailedId: FILE_1 }
  const row = accountRows(s, { sgbxi: run })[0]
  assert.equal(row.error, "Das hat nicht geklappt.")
  assert.deepEqual(retryAction(run, "sgbxi", monthFiles(s)), { kind: "retry-failed", importId: FILE_1 })
})

test("retry: after a failed run, the files that failed run again, else what is still open", () => {
  const { s } = secondFileUploaded()
  const files = monthFiles(s)
  assert.deepEqual(retryAction({ status: "error", message: "x", importIds: [FILE_2] }, "sgbv", files), {
    kind: "process",
    runs: [{ mode: "sgbv", importId: FILE_2, fileName: files[1].fileName }],
  })
  assert.deepEqual(retryAction({ status: "error", message: "x" }, "sgbv", files), {
    kind: "process",
    runs: pendingRuns(files, ["sgbv"]),
  })
})

test("closeFailureRefusal: out-of-date lists reload, input problems stay in the dialog", () => {
  const notOpen = closeFailureRefusal({ status: 409, body: { detail: "x", code: "not_open", chunk_ids: ["a"] } })
  assert.equal(notOpen.reload, true)
  assert.match(notOpen.message, /nicht mehr offen.*Die Liste wird neu geladen\.$/)
  const changed = closeFailureRefusal({ status: 409, body: { detail: "x", code: "import_changed" } })
  assert.equal(changed.reload, true)
  assert.match(changed.message, /neu eingelesen/)
  assert.equal(closeFailureRefusal({ status: 404, body: null }).reload, true)
  assert.deepEqual(closeFailureRefusal({ status: 422, body: null }), {
    reload: false,
    message: "Bitte geben Sie einen Grund an (mindestens 3 Zeichen).",
  })
  assert.equal(closeFailureRefusal({ status: 401 }).message, "Ihre Sitzung ist abgelaufen. Bitte melden Sie sich erneut an.")
  const offline = closeFailureRefusal(new TypeError("Failed to fetch"))
  assert.equal(offline.reload, false)
  assert.match(offline.message, /Bitte versuchen Sie es erneut\.$/)
})

test("closedFailureToast names the patient, never the reason", () => {
  assert.equal(closedFailureToast("Vorlage, Elfriede"), "Eintrag von Vorlage, Elfriede ohne Übernahme abgeschlossen.")
  assert.equal(closedFailureToast(null), "Eintrag ohne Übernahme abgeschlossen.")
})
