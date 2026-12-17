// Run with `npm test` (node --test, Node ≥ 22.18 strips the types).
import { test } from "node:test"
import assert from "node:assert/strict"

import { GENERIC_ERROR, SESSION_EXPIRED, errorText, looksGerman, messageOf } from "./error-text.ts"

test("a German refusal from the backend is shown as it is", () => {
  const detail = "Das PDF von Rechnung 900033 zeigt noch die alten Beträge. Bitte erstellen Sie es zuerst neu."
  assert.equal(errorText(409, detail), detail)
  assert.equal(errorText(422, "Höchstens 500 Rechnungen auf einmal."), "Höchstens 500 Rechnungen auf einmal.")
})

test("English details, 5xx and missing details get the German sentence (glossary §8)", () => {
  assert.equal(errorText(404, "Patient not found"), GENERIC_ERROR)
  assert.equal(errorText(500, "Operation failed; verify input and database readiness"), GENERIC_ERROR)
  assert.equal(errorText(503, "Bitte später erneut versuchen"), GENERIC_ERROR)
  assert.equal(errorText(422, undefined), GENERIC_ERROR)
  assert.equal(errorText(400, "  "), GENERIC_ERROR)
})

test("an expired session says so", () => {
  assert.equal(errorText(401, "Invalid or expired session"), SESSION_EXPIRED)
})

test("German is recognised by its words, not by a name", () => {
  assert.ok(looksGerman("Für diesen Patienten fehlt der Startmonat."))
  assert.ok(!looksGerman("Patient not found"))
  assert.ok(!looksGerman("Failed to fetch"))
})

test("messageOf: backend errors keep their (German) message, network errors get the fallback", () => {
  const api = Object.assign(new Error(GENERIC_ERROR), { status: 500 })
  assert.equal(messageOf(api, "Fallback"), GENERIC_ERROR)
  assert.equal(messageOf(new TypeError("Failed to fetch"), "Die Liste konnte nicht geladen werden."), "Die Liste konnte nicht geladen werden.")
  assert.equal(messageOf(new Error("Bitte wählen Sie eine Datei."), "Fallback"), "Bitte wählen Sie eine Datei.")
  assert.equal(messageOf("nope", "Fallback"), "Fallback")
})
