// Run with `npm test` (node --test, Node ≥ 22.18 strips the types). A stubbed Response, no network.
import { test } from "node:test"
import assert from "node:assert/strict"

import { readInvoiceFilesFailure, readInvoiceFilesResponse, type InvoiceFilesProgress } from "./invoice-files-download.ts"

const bytes = (n: number) => new Uint8Array(n).fill(1)

test("reads the file, the safe server name and the counts, with progress", async () => {
  const response = new Response(bytes(10), {
    headers: {
      "Content-Length": "10",
      "Content-Disposition": 'attachment; filename="Rechnungen_2026-11.zip"',
      "X-Invoice-Files-Included": "52",
      "X-Invoice-Files-Skipped": "3",
    },
  })
  const progress: InvoiceFilesProgress[] = []
  const file = await readInvoiceFilesResponse("zip", response, (p) => progress.push(p))
  assert.equal(file.fileName, "Rechnungen_2026-11.zip")
  assert.equal(file.included, 52)
  assert.equal(file.skipped, 3)
  assert.equal(file.blob.size, 10)
  assert.equal(file.blob.type, "application/zip")
  assert.deepEqual(progress[0], { phase: "loading", percent: 0 })
  assert.deepEqual(progress.at(-1), { phase: "loading", percent: 100 })
})

test("missing count header stays null; unsafe name and missing size fall back (fe11 N8)", async () => {
  const response = new Response(bytes(4), {
    headers: { "Content-Disposition": 'attachment; filename="../../etc/passwd.pdf"' },
  })
  const progress: InvoiceFilesProgress[] = []
  const file = await readInvoiceFilesResponse("pdf", response, (p) => progress.push(p))
  assert.equal(file.included, null)
  assert.equal(file.skipped, null)
  assert.equal(file.fileName, "Sammeldruck_Rechnungen.pdf")
  assert.deepEqual(progress, [{ phase: "loading", percent: null }])
})

test("refusal body: 409 object with skipped rows, 413 string, validation list and non-JSON fall back", async () => {
  const skipped = [{ billing_detail_id: "b1", invoice_number: 900001, reason: "no_pdf", message: "Kein PDF vorhanden." }]
  const conflict = await readInvoiceFilesFailure(
    new Response(JSON.stringify({ detail: { message: "Keine der Rechnungen hat ein PDF.", skipped } }), { status: 409 }),
    "Fallback"
  )
  assert.equal(conflict.message, "Keine der Rechnungen hat ein PDF.")
  assert.deepEqual(conflict.skipped, skipped)

  const tooLarge = await readInvoiceFilesFailure(new Response(JSON.stringify({ detail: "Das Sammel-PDF wäre zu groß." }), { status: 413 }), "Fallback")
  assert.equal(tooLarge.message, "Das Sammel-PDF wäre zu groß.")

  const validation = await readInvoiceFilesFailure(new Response(JSON.stringify({ detail: [{ msg: "field required" }] }), { status: 422 }), "Fallback")
  assert.deepEqual(validation, { message: "Fallback", skipped: [] })

  const html = await readInvoiceFilesFailure(new Response("<html>Bad Gateway</html>", { status: 502 }), "Fallback")
  assert.deepEqual(html, { message: "Fallback", skipped: [] })
})
