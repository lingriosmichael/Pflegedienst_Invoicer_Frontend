// Run with `npm test` (node --test).
import { test } from "node:test"
import assert from "node:assert/strict"

import { formatMoneyDisplay, formatMoneyEditing, parseGermanMoney } from "./money-input.ts"

const nbsp = "\u00a0"

test("shows amounts as 1.497,00 €", () => {
  assert.equal(formatMoneyDisplay(1497), `1.497,00${nbsp}€`)
  assert.equal(formatMoneyEditing(1497), "1.497,00")
  assert.equal(formatMoneyEditing(0.5), "0,50")
})

test("parses what staff type", () => {
  assert.equal(parseGermanMoney("1.497,00"), 1497)
  assert.equal(parseGermanMoney("1497,00"), 1497)
  assert.equal(parseGermanMoney("1497,5"), 1497.5)
  assert.equal(parseGermanMoney("1497,"), 1497)
  assert.equal(parseGermanMoney("1497"), 1497)
  assert.equal(parseGermanMoney("1.497"), 1497)
  assert.equal(parseGermanMoney("1497.5"), 1497.5)
  assert.equal(parseGermanMoney(`1.497,00${nbsp}€`), 1497)
  assert.equal(parseGermanMoney(" 12,34 € "), 12.34)
  assert.equal(parseGermanMoney("0,1"), 0.1)
})

test("rejects what is not an amount", () => {
  for (const text of ["", "abc", "-5", "1,234", "12,345", "1.49,00", "1..2", "1,2,3"]) {
    assert.equal(parseGermanMoney(text), null, text)
  }
})
