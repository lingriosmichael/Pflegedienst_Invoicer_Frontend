// Run with `npm test` (node --test, Node ≥ 22.18 strips the types). Invented numbers only.
import { test } from "node:test"
import assert from "node:assert/strict"

import type { InvoiceFileSkip } from "./api"
import {
  checkCounts,
  checkFailure,
  checkDescription,
  checkQuestion,
  downloadFailure,
  downloadMessage,
  fileSkipMessage,
  groupNumbers,
  groupSkipped,
  missingAfterDownload,
  progressLabel,
} from "./invoice-files.ts"

function skip(id: string, number: number | null, reason: InvoiceFileSkip["reason"], message = ""): InvoiceFileSkip {
  return { billing_detail_id: id, invoice_number: number, reason, message }
}

test("skip message: the backend text wins, the local text is the fallback", () => {
  assert.equal(fileSkipMessage(skip("a", 1, "file_missing", "PDF-Datei nicht gefunden.")), "PDF-Datei nicht gefunden.")
  assert.equal(fileSkipMessage(skip("a", null, "draft")), "Entwurf: noch keine Rechnungsnummer und kein PDF.")
  assert.equal(
    fileSkipMessage({ reason: "something_new" as InvoiceFileSkip["reason"], message: "" }),
    "Kein PDF vorhanden."
  )
})

test("skipped rows are grouped by reason, largest first, numbers ascending", () => {
  const groups = groupSkipped([
    skip("a", 900045, "pdf_outdated"),
    skip("b", null, "draft"),
    skip("c", 900041, "pdf_outdated"),
    skip("d", null, "draft"),
    skip("e", null, "draft"),
    skip("f", 900050, "issue_failed"),
  ])
  assert.deepEqual(
    groups.map((g) => [g.reason, g.count, g.numbers, g.withoutNumber]),
    [
      ["draft", 3, [], 3],
      ["pdf_outdated", 2, [900041, 900045], 0],
      ["issue_failed", 1, [900050], 0],
    ]
  )
  assert.equal(groups[1].message, "Nach dem Ausstellen geändert: bitte zuerst das PDF neu erstellen.")
})

test("group numbers: plain digits (no thousands dot), capped, drafts counted", () => {
  const [outdated] = groupSkipped([skip("a", 900045, "pdf_outdated"), skip("b", 900041, "pdf_outdated")])
  assert.equal(groupNumbers(outdated), "Nr. 900041, 900045")
  const many = groupSkipped(Array.from({ length: 15 }, (_, i) => skip(`x${i}`, 900100 + i, "file_missing")))[0]
  assert.equal(groupNumbers(many, 3), "Nr. 900100, 900101, 900102 und 12 weitere")
  const [drafts] = groupSkipped([skip("a", null, "draft")])
  assert.equal(groupNumbers(drafts), "1 Entwurf")
  const [two] = groupSkipped([skip("a", null, "draft"), skip("b", null, "draft")])
  assert.equal(groupNumbers(two), "2 Entwürfe")
  const [notFound] = groupSkipped([skip("a", null, "not_found")])
  assert.equal(groupNumbers(notFound), "1 ohne Rechnungsnummer")
})

test("dialog question, consequence and counts", () => {
  assert.equal(checkQuestion("zip", { included_count: 52 }), "52 Rechnungen als ZIP herunterladen?")
  assert.equal(checkQuestion("pdf", { included_count: 1 }), "1 Rechnung als Sammeldruck herunterladen?")
  assert.equal(checkQuestion("zip", { included_count: 0 }), "Keine dieser Rechnungen hat ein PDF")
  assert.match(checkDescription("pdf", { included_count: 3 }), /Zum Ausdrucken\. Die Datei enthält Rechnungen mehrerer Patienten: bitte nicht per E-Mail weitergeben\.$/)
  assert.match(checkDescription("zip", { included_count: 0 }), /werden nicht heruntergeladen/)
  assert.equal(checkCounts({ included_count: 1204, skipped_count: 2 }), "1.204 enthalten · 2 übersprungen")
  assert.equal(checkCounts({ included_count: 5, skipped_count: 0 }), "5 enthalten")
})

test("progress in the button", () => {
  assert.equal(progressLabel("zip", { phase: "building" }), "ZIP wird erstellt …")
  assert.equal(progressLabel("zip", { phase: "loading", percent: 40 }), "ZIP wird geladen … 40\u00a0%")
  assert.equal(progressLabel("pdf", { phase: "loading", percent: null }), "Sammel-PDF wird geladen …")
  assert.equal(progressLabel("pdf", { phase: "building" }), "Sammel-PDF wird erstellt …")
})

test("result message", () => {
  assert.equal(downloadMessage("zip", 52, 0), "ZIP heruntergeladen: 52 Rechnungen.")
  assert.equal(downloadMessage("pdf", 1, 1), "Sammel-PDF heruntergeladen: 1 Rechnung, 1 fehlt.")
  // No count header: no number, no promise (fe11 N8).
  assert.equal(downloadMessage("zip", null, 0), "ZIP heruntergeladen.")
  assert.equal(downloadMessage("zip", 50, 2), "ZIP heruntergeladen: 50 Rechnungen, 2 fehlen.")
})

test("missing after download: the second check names the promised invoices it now skips", () => {
  const promised = [
    { billing_detail_id: "a", invoice_number: 900041 },
    { billing_detail_id: "b", invoice_number: 900042 },
    { billing_detail_id: "c", invoice_number: 900043 },
  ]
  // Nothing missing: no second check needed.
  assert.deepEqual(missingAfterDownload(promised, 3, null), { named: [], unexplained: 0 })
  // b's file vanished: named with its reason. A draft that was skipped before is not "missing".
  const recheck = { skipped: [skip("b", 900042, "file_missing", "PDF-Datei nicht gefunden."), skip("z", null, "draft")] }
  const result = missingAfterDownload(promised, 2, recheck)
  assert.deepEqual(result.named.map((row) => [row.invoice_number, row.reason, row.message]), [
    [900042, "file_missing", "PDF-Datei nicht gefunden."],
  ])
  assert.equal(result.unexplained, 0)
  // One short, but the check finds nothing (a PDF that broke while merging): counted, not guessed.
  assert.deepEqual(missingAfterDownload(promised, 2, { skipped: [] }), { named: [], unexplained: 1 })
  // Second check failed: still counted.
  assert.deepEqual(missingAfterDownload(promised, 1, null), { named: [], unexplained: 2 })
})

/** Same shape as api.ts `InvoiceFilesError` (that module can't load under node --test). */
function filesError(message: string, status: number, skipped: InvoiceFileSkip[] = []): Error {
  const error = new Error(message) as Error & { status: number; skipped: InvoiceFileSkip[] }
  error.name = "InvoiceFilesError"
  error.status = status
  error.skipped = skipped
  return error
}

const TOO_MANY = "Höchstens 500 Rechnungen auf einmal. Bitte grenzen Sie die Auswahl oder den Filter ein."
const TOO_LARGE = "Das Sammel-PDF wäre zu groß. Bitte laden Sie die Rechnungen als ZIP herunter."

test("download failure: a dropped connection or a 401/503 gets German text and a retry, never the raw message", () => {
  for (const error of [
    new TypeError("Failed to fetch"),
    new TypeError("Load failed"),
    filesError("Invalid or expired session", 401),
    filesError("Backend initialization is incomplete", 503),
    filesError("Internal Server Error", 500),
    "network error",
    null,
  ]) {
    const zip = downloadFailure("zip", error)
    assert.equal(zip.title, "Die ZIP-Datei konnte nicht erstellt werden.")
    assert.match(zip.description ?? "", /Bitte prüfen Sie die Verbindung und versuchen Sie es erneut\./)
    assert.equal(zip.retry, true)
    assert.deepEqual(zip.skipped, [])
    assert.equal(downloadFailure("pdf", error).title, "Das Sammel-PDF konnte nicht erstellt werden.")
  }
})

test("download failure: an ApiError that isn't an InvoiceFilesError never shows its message, even with status 422", () => {
  const other = Object.assign(new Error("field required"), { name: "ApiError", status: 422 })
  assert.equal(downloadFailure("zip", other).title, "Die ZIP-Datei konnte nicht erstellt werden.")
})

test("download failure 413/422: only the backend text, no description, no retry", () => {
  assert.deepEqual(downloadFailure("pdf", filesError(TOO_LARGE, 413)), { title: TOO_LARGE, skipped: [], retry: false })
  assert.deepEqual(downloadFailure("zip", filesError(TOO_MANY, 422)), { title: TOO_MANY, skipped: [], retry: false })
})

test("download failure 409: the backend text and the invoices without a PDF, no retry", () => {
  const skipped = [skip("a", 900041, "pdf_outdated"), skip("b", null, "draft")]
  const view = downloadFailure("zip", filesError("Keine dieser Rechnungen hat ein PDF.", 409, skipped))
  assert.equal(view.title, "Keine dieser Rechnungen hat ein PDF.")
  assert.equal(view.description, "Es wurde keine Datei gespeichert. Diese Rechnungen haben kein PDF:")
  assert.deepEqual(view.skipped, skipped)
  assert.equal(view.retry, false)
  assert.equal(downloadFailure("zip", filesError("Keine dieser Rechnungen hat ein PDF.", 409)).description, "Es wurde keine Datei gespeichert.")
})

test("check failure: German fallback and retry for anything but 409/413/422", () => {
  for (const error of [new TypeError("Failed to fetch"), filesError("Invalid or expired session", 401)]) {
    assert.deepEqual(checkFailure(error), {
      title: "Die Rechnungen konnten nicht geprüft werden.",
      description: "Bitte prüfen Sie die Verbindung und versuchen Sie es erneut.",
      retry: true,
    })
  }
})

test("check failure 413/422: only the backend text, no retry", () => {
  assert.deepEqual(checkFailure(filesError(TOO_MANY, 422)), { title: TOO_MANY, retry: false })
  assert.deepEqual(checkFailure(filesError(TOO_LARGE, 413)), { title: TOO_LARGE, retry: false })
})

test("an empty backend text falls back to the German default", () => {
  assert.equal(checkFailure(filesError("  ", 422)).title, "Die Rechnungen konnten nicht geprüft werden.")
})

test("busy (429, two builds running): the backend's German text and a retry", () => {
  const busy = filesError("Es wird gerade schon eine Datei erstellt. Bitte versuchen Sie es gleich noch einmal.", 429)
  const view = downloadFailure("zip", busy)
  assert.equal(view.title, "Es wird gerade schon eine Datei erstellt. Bitte versuchen Sie es gleich noch einmal.")
  assert.equal(view.retry, true)
  assert.equal(view.description, "Es wurde keine Datei gespeichert.")
})

test("m8: the check names cancelled and already sent invoices in the file", async () => {
  const { includedStatusNote } = await import("./invoice-files.ts")
  const check = { included: [{ billing_detail_id: "a", invoice_number: 1 }, { billing_detail_id: "b", invoice_number: 2 }, { billing_detail_id: "c", invoice_number: 3 }, { billing_detail_id: "d", invoice_number: 4 }] }
  const rows = [
    { billing_detail_id: "a", status: "cancelled" },
    { billing_detail_id: "b", status: "sent" },
    { billing_detail_id: "c", status: "overdue" },
    { billing_detail_id: "d", status: "issued" },
    { billing_detail_id: "e", status: "cancelled" }, // selected, but skipped by the check
  ]
  assert.equal(includedStatusNote(check, rows), "1 storniert · 2 bereits versendet")
  assert.equal(includedStatusNote(check, rows.filter((row) => row.status === "issued")), null)
  assert.equal(includedStatusNote(check, undefined), null)
})
