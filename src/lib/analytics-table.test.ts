// Run with `npm test` (node --test, Node ≥ 22.18 strips the types).
import { test } from "node:test"
import assert from "node:assert/strict"

import { columnTotals, countTick, csvFileName, euroTick, formatCell, monthCsv } from "./analytics-table.ts"

// Invented sums.
const rows = [
  { month: "10/2026", SGBXI: 12345.5, count: 3 },
  { month: "11/2026", SGBXI: 0.1, count: 1204 },
]
const columns = [
  { key: "SGBXI", label: "SGB XI", kind: "euro" as const },
  { key: "count", label: "Anzahl Einträge", kind: "count" as const },
]

test("axis labels use German separators and the euro sign (W3)", () => {
  assert.equal(euroTick(10000), "10.000\u00a0€")
  assert.equal(countTick(1204), "1.204")
})

test("table cells and totals", () => {
  assert.equal(formatCell(12345.5, "euro"), "12.345,50\u00a0€")
  assert.equal(formatCell("x", "count"), "0")
  assert.deepEqual(columnTotals(rows, columns), { SGBXI: 12345.6, count: 1207 })
})

test("CSV for German Excel: BOM, semicolons, decimal comma, no grouping", () => {
  const csv = monthCsv(rows, columns)
  assert.ok(csv.startsWith("\ufeffMonat;SGB XI (EUR);Anzahl Einträge\r\n"))
  assert.match(csv, /\r\n10\/2026;12345,50;3\r\n/)
  assert.match(csv, /11\/2026;0,10;1204\r\n$/)
})

test("CSV file name is ASCII", () => {
  assert.equal(csvFileName("SGB XI und Entlastungsleistung", "2026"), "Auswertung_SGB-XI-und-Entlastungsleistung_2026.csv")
  assert.equal(csvFileName("Abrechnungsübersicht", null), "Auswertung_Abrechnungsuebersicht.csv")
})
