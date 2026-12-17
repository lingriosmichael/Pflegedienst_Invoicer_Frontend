// Run with `npm test` (node --test).
import { test } from "node:test"
import assert from "node:assert/strict"

import { fileNameFromContentDisposition, invoiceFileName } from "./invoice-file-name.ts"

test("reads the server's file name", () => {
  assert.equal(fileNameFromContentDisposition('attachment; filename="Rechnung_900033.pdf"'), "Rechnung_900033.pdf")
  assert.equal(fileNameFromContentDisposition("attachment; filename=Rechnung_900033.pdf"), "Rechnung_900033.pdf")
  assert.equal(fileNameFromContentDisposition("attachment; filename*=utf-8''Rechnung_900033.pdf"), "Rechnung_900033.pdf")
  assert.equal(
    invoiceFileName('attachment; filename="Rechnung_900033_Beispiel-Erika_2026-11.pdf"', 900033),
    "Rechnung_900033_Beispiel-Erika_2026-11.pdf",
  )
  assert.equal(fileNameFromContentDisposition(null), null)
  assert.equal(fileNameFromContentDisposition("inline"), null)
})

test("falls back to the invoice number when the header is missing or unsafe", () => {
  assert.equal(invoiceFileName('attachment; filename="Rechnung_900033.pdf"', 1), "Rechnung_900033.pdf")
  assert.equal(invoiceFileName(null, 900033), "Rechnung_900033.pdf")
  assert.equal(invoiceFileName('attachment; filename="../etc/passwd.pdf"', 900033), "Rechnung_900033.pdf")
  assert.equal(invoiceFileName(null, null), "Rechnung.pdf")
})

test("a Stornorechnung keeps the server's name, else falls back to its own prefix", () => {
  assert.equal(
    invoiceFileName('attachment; filename="Stornorechnung_4791_Muster-Hans_2026-11.pdf"', 4791, "Stornorechnung"),
    "Stornorechnung_4791_Muster-Hans_2026-11.pdf"
  )
  assert.equal(invoiceFileName(null, 4791, "Stornorechnung"), "Stornorechnung_4791.pdf")
  assert.equal(invoiceFileName(null, null, "Stornorechnung"), "Stornorechnung.pdf")
})
