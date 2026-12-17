// Run with `npm test` (node --test, Node ≥ 22.18 strips the types).
import { test } from "node:test"
import assert from "node:assert/strict"

import type { ReconciliationItem } from "./api"
import {
  absetzungEuro,
  confirmTexts,
  dismissTexts,
  displayName,
  entlastungChoices,
  issueEntlastungTexts,
  itemPatientName,
  patientForInsurance,
  rzhErrorText,
  serviceMonthLabel,
} from "./rzh-review.ts"

// Invented patients, insurance numbers and amounts.
function item(overrides: Partial<ReconciliationItem> = {}): ReconciliationItem {
  return {
    reconciliation_item_id: "ri_1",
    section_type: "patient",
    reason_code: "ENTITLEMENT_EXHAUSTED",
    amount_cents: -3150,
    match_status: "matched",
    match_method: "auto",
    patient_id: "pat_1",
    patient_name: "Erfunden, Gerhard",
    matched_care_event_id: "ce_1",
    candidate_care_event_ids: null,
    apply_status: "not_applied",
    service_period_start: "01.08.26",
    service_period_end: "31.08.26",
    original_invoice_number: null,
    created_at: null,
    last_observed_batch_id: null,
    patient_name_raw: "ERFUNDEN, GERHARD",
    insurance_number: "X123456789",
    care_account: "4064",
    reason_raw: null,
    entlastung_available_before: null,
    entlastung_reference_covered: null,
    entlastung_reference_owed: null,
    entlastung_balance_after: null,
    already_invoiced: false,
    dismissed_reason: null,
    dismissed_at: null,
    dismissed_by: null,
    ...overrides,
  }
}

test("names from the RZH PDF in normal casing (R8)", () => {
  assert.equal(displayName("UNBEKANNT, ROSWITHA"), "Unbekannt, Roswitha")
  assert.equal(displayName("MÜLLER-LÜDENSCHEID, ÄNNE"), "Müller-Lüdenscheid, Änne")
  assert.equal(displayName("Beispiel, Erika"), "Beispiel, Erika")
  assert.equal(displayName(null), "")
  assert.equal(itemPatientName(item({ patient_name: null })), "Erfunden, Gerhard")
  assert.equal(itemPatientName(item({ patient_name: null, patient_name_raw: null })), "Unbekannter Patient")
})

test("Absetzung shown as a positive amount", () => {
  assert.equal(absetzungEuro(-3150), "31,50\u00a0€")
  assert.equal(absetzungEuro(3150), "31,50\u00a0€")
})

test("Leistungsmonat from the RZH dates", () => {
  assert.equal(serviceMonthLabel("01.08.26"), "August 2026")
  assert.equal(serviceMonthLabel(null, "31.12.2026"), "Dezember 2026")
  assert.equal(serviceMonthLabel("kaputt"), null)
})

test("R5: the confirm dialog names the patient and the amount", () => {
  const texts = confirmTexts(item())
  assert.equal(texts.title, "Erfunden, Gerhard zahlt 31,50\u00a0€ selbst?")
  assert.match(texts.body, /^Die Kasse hat diesen Betrag für August 2026 abgesetzt\. Danach können Sie dafür eine Privatrechnung ausstellen\./)
  assert.match(dismissTexts(item()).title, /^Absetzung von 31,50\u00a0€ für Erfunden, Gerhard ohne Rechnung abschließen\?$/)
  assert.equal(issueEntlastungTexts("ERFUNDEN, GERHARD", 31.5).title, "Rechnung über 31,50\u00a0€ für Erfunden, Gerhard ausstellen?")
})

test("R4: patient preselected by the insurance number RZH printed", () => {
  const patients = [
    { id: "pat_1", name: "Erfunden, Gerhard", insurance_number: "x 123 456 789" },
    { id: "pat_2", name: "Beispiel, Erika", insurance_number: "Y987654321" },
  ]
  assert.equal(patientForInsurance(patients, "X123456789")?.id, "pat_1")
  assert.equal(patientForInsurance(patients, "Z000"), null)
  assert.equal(patientForInsurance(patients, null), null)
})

test("R4: only Entlastungsleistungen 4064, suggestions first, then newest", () => {
  const base = { invoicing_month: "092026", sum_total: 195 }
  const choices = entlastungChoices(
    [
      { ...base, care_event_id: "sgbxi", event_type: "SGBXI", care_account: "", period_start_date: "01.08.26", period_end_date: "31.08.26" },
      { ...base, care_event_id: "jul", event_type: "Entleistung", care_account: "4064", period_start_date: "01.07.26", period_end_date: "31.07.26" },
      { ...base, care_event_id: "sep", event_type: "Entleistung", care_account: "4064", period_start_date: "01.09.2026", period_end_date: "30.09.2026" },
      { ...base, care_event_id: "aug", event_type: "Entleistung", care_account: "4064", period_start_date: "01.08.26", period_end_date: "31.08.26" },
      { ...base, care_event_id: "aug", event_type: "Entleistung", care_account: "4064", period_start_date: "01.08.26", period_end_date: "31.08.26" },
      { ...base, care_event_id: "vp", event_type: "Verhinderungspflege", care_account: "4050", period_start_date: "01.08.26", period_end_date: "31.08.26" },
    ],
    ["jul"]
  )
  assert.deepEqual(choices.map((c) => c.careEventId), ["jul", "sep", "aug"])
  assert.equal(choices[0].suggested, true)
})

test("backend refusals become German, never the raw text", () => {
  assert.match(rzhErrorText(new Error("Selected care event belongs to a different patient")), /anderen Patienten/)
  assert.match(rzhErrorText(new Error("Applied reconciliation items cannot be rematched")), /bereits abgeschlossen/)
  assert.match(rzhErrorText(new Error("Issued invoice requires an explicit accounting correction")), /bereits eine Rechnung/)
  assert.match(rzhErrorText(new Error("Something unexpected")), /^Das hat nicht geklappt/)
  assert.match(rzhErrorText("nope"), /^Das hat nicht geklappt/)
})

test("RZH: the backend's English text is read from ApiError.detail, not the German message", () => {
  const error = Object.assign(new Error("Das hat nicht geklappt."), { status: 409, detail: "Selected care event belongs to a different patient" })
  assert.match(rzhErrorText(error), /anderen Patienten/)
})
