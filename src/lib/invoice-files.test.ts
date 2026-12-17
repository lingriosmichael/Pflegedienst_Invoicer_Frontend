// Run with `npm test` (node --test, Node ≥ 22.18 strips the types). Invented numbers only.
import { test } from "node:test"
import assert from "node:assert/strict"

import type { InvoiceFileSkip } from "./api"
import {
  checkCounts,
  checkDescription,
  checkQuestion,
  downloadMessage,
  fileSkipMessage,
  groupNumbers,
  groupSkipped,
  invoiceFilesFilter,
  missingAfterDownload,
  progressLabel,
} from "./invoice-files.ts"
import { invoiceApiParams, parseInvoiceFilters } from "./invoice-list.ts"

const DEC_17 = new Date(2026, 11, 17)
const filtersOf = (query: string) => parseInvoiceFilters(new URLSearchParams(query), DEC_17)

function skip(id: string, number: number | null, reason: InvoiceFileSkip["reason"], message = ""): InvoiceFileSkip {
  return { billing_detail_id: id, invoice_number: number, reason, message }
}

test("filter body mirrors the list query: month, status code, Art, search, patient, Nur Rechnungen", () => {
  const body = invoiceFilesFilter(filtersOf("monat=112026&status=ausgestellt&art=sgbxi&q=Beispiel&patient=pat_ab12"))
  assert.deepEqual(body, {
    abrechnungsmonat: "112026",
    status: ["issued"],
    art: "sgbxi",
    q: "Beispiel",
    patient_id: "pat_ab12",
    nur_rechnungen: true,
  })
})

test("filter body: defaults to last month, no status, Nur Rechnungen off when the URL says so", () => {
  const body = invoiceFilesFilter(filtersOf("nur_rechnungen=nein"))
  assert.deepEqual(body, {
    abrechnungsmonat: "112026",
    status: [],
    art: null,
    q: null,
    patient_id: null,
    nur_rechnungen: false,
  })
})

test("filter body: a number search drops status and Art, exactly like GET /invoices", () => {
  const filters = filtersOf("monat=alle&status=versendet&art=entlastung&q=900033")
  const body = invoiceFilesFilter(filters)
  assert.deepEqual(body.status, [])
  assert.equal(body.art, null)
  assert.equal(body.q, "900033")
  assert.equal(body.abrechnungsmonat, "alle")
  const params = invoiceApiParams(filters, { page: null })
  assert.equal(params.get("status"), null)
  assert.equal(params.get("art"), null)
})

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
  assert.match(checkDescription("pdf", { included_count: 3 }), /bitte nicht verschicken/)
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
