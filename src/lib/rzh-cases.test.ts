// Run with `npm test` (node --test, Node ≥ 22.18 strips the types).
// Invented patients, insurance numbers and amounts only.
import { test } from "node:test"
import assert from "node:assert/strict"

import type { ReconciliationCase, ReconciliationCases, ReconciliationItem } from "./api"
import {
  answersOnEnter,
  autoSettledCase,
  caseCard,
  currentIndex,
  disabledReasonText,
  doneText,
  monthLabel,
  needsItemsForAutoCases,
  patientPickPath,
  resultLine,
  stepCases,
} from "./rzh-cases.ts"

function rzhCase(overrides: Partial<ReconciliationCase> = {}, facts: Partial<ReconciliationCase["facts"]> = {}): ReconciliationCase {
  return {
    reconciliation_item_id: "ri_1",
    case_type: "private_share",
    reason_code: "ENTITLEMENT_EXHAUSTED",
    patient_id: "pat_1",
    display_name: "Beispiel, Erika",
    leistungsmonat: "082026",
    amount_cents: 3150,
    match_status: "matched",
    matched_care_event_id: "evt_1",
    file: { batch_id: "b1", display_name: "November.pdf" },
    facts: {
      reason_code: "ENTITLEMENT_EXHAUSTED",
      reason_raw: "Jahresbetrag ausgeschöpft",
      rzh_amount_cents: -3150,
      service_period_start: "01.08.26",
      service_period_end: "31.08.26",
      original_invoice_number: "4711",
      patient_name_raw: "BEISPIEL, ERIKA",
      insurance_number: "X100000001",
      name_check: "same",
      current_entlastung_method: true,
      billed_cents: 16250,
      paid_by_kasse_cents: 13100,
      billing_detail_id: "bd_1",
      billing_status: "covered_insurance",
      invoice_number: null,
      entlastung_balance_after_cents: 0,
      entlastung_month_imported: null,
      ...facts,
    },
    suggestion: { action: "confirm_private_amount", care_event_id: "evt_1", requires_match: false, enabled: true },
    alternatives: [{ action: "dismiss", reason_text: "Jahresbetrag ausgeschöpft" }],
    created_at: null,
    ...overrides,
  }
}

function casesResponse(overrides: Partial<ReconciliationCases> = {}): ReconciliationCases {
  return {
    status: "ok",
    monat: "112026",
    files: [
      { import_id: "i1", batch_id: "b1", display_name: "November.pdf", abrechnungsmonat: "112026", parse_status: "parsed", item_count: 3, warnings_count: 0, needs_review: false },
    ],
    counts: { absetzungen: 12, decided: 9, open: 3, auto_settled: 0, cases: 3 },
    cases: [],
    auto_settled: [],
    auto_settle_applied: false,
    financial_effects_applied: false,
    ...overrides,
  }
}

const nbsp = (text: string) => text.replace(/\u00a0/g, " ")

test("private share: the question and the main button name patient, amount and month", () => {
  const card = caseCard(rzhCase())
  assert.equal(nbsp(card.title), "Zahlt Beispiel, Erika 31,50 € für August 2026 selbst?")
  assert.equal(card.primary.kind, "confirm")
  assert.equal(nbsp(card.primary.label), "Ja, Beispiel, Erika zahlt 31,50 € für August 2026 selbst")
  assert.equal(card.primary.careEventId, "evt_1")
  assert.equal(card.primary.requiresMatch, false)
  assert.deepEqual(card.secondary.map((a) => a.label), ["Ohne Rechnung abschließen"])
  assert.equal(card.secondary[0].reasonText, "Jahresbetrag ausgeschöpft")
  assert.deepEqual(
    card.facts.map((f) => [f.label, nbsp(f.value)]),
    [
      ["Abgerechnet", "162,50 €"],
      ["Von der Kasse bezahlt", "131,00 €"],
      ["Grund laut RZH", "Jahresbetrag ausgeschöpft"],
    ]
  )
  assert.equal(nbsp(card.smallFact ?? ""), "Restguthaben Entlastung 2026 laut App: 0,00 €")
  assert.deepEqual(card.meta.map(nbsp), ["Beispiel, Erika", "Leistungsmonat August 2026", "Absetzung 31,50 €", "Datei November.pdf"])
  assert.equal(card.note, null)
})

test("the 2026 balance is hidden for other years", () => {
  assert.equal(caseCard(rzhCase({ leistungsmonat: "012027" }, { entlastung_balance_after_cents: 5000 })).smallFact, null)
  assert.equal(caseCard(rzhCase({}, { entlastung_balance_after_cents: null })).smallFact, null)
})

test("a suggestion with enabled false stays visible, disabled, with a German reason", () => {
  const card = caseCard(
    rzhCase({
      reason_code: "DIRECT_PAYMENT",
      suggestion: { action: "confirm_private_amount", care_event_id: "evt_1", requires_match: false, enabled: false, disabled_reason: "reason_not_confirmable_yet" },
    })
  )
  assert.equal(card.primary.kind, "confirm")
  assert.equal(card.primary.enabled, false)
  assert.equal(
    card.primary.disabledReason,
    "Bei Direktzahlung kann die App den Privatanteil noch nicht bestätigen. Die Absetzung bleibt offen, bis die App sie dem Patienten in Rechnung stellen kann."
  )
  assert.equal(disabledReasonText("something_new"), "Diese Antwort ist in der App noch nicht möglich.")
})

test("Direktzahlung is billed to the patient: never closed without an invoice while confirm is disabled (B1)", () => {
  const direct = (enabled: boolean) =>
    caseCard(
      rzhCase({
        reason_code: "DIRECT_PAYMENT",
        suggestion: {
          action: "confirm_private_amount",
          care_event_id: "evt_1",
          requires_match: false,
          enabled,
          ...(enabled ? {} : { disabled_reason: "reason_not_confirmable_yet" }),
        },
        alternatives: [{ action: "dismiss", reason_text: "Direktzahlung" }],
      })
    )
  // Backend allows the confirm: it is the main button, closing without an invoice only a link.
  const open = direct(true)
  assert.equal(open.primary.kind, "confirm")
  assert.equal(open.primary.enabled, true)
  assert.equal(nbsp(open.primary.label), "Ja, Beispiel, Erika zahlt 31,50 € für August 2026 selbst")
  assert.deepEqual(open.secondary.map((a) => a.label), ["Ohne Rechnung abschließen"])
  // Backend cannot confirm yet: no way to close it without an invoice, the case stays open.
  const waiting = direct(false)
  assert.equal(waiting.primary.enabled, false)
  assert.deepEqual(waiting.secondary, [])
})

test("several entries: the suggested entry needs a match first; the others form one pick list", () => {
  const card = caseCard(
    rzhCase({
      case_type: "several_entries",
      match_status: "ambiguous",
      matched_care_event_id: null,
      suggestion: { action: "confirm_private_amount", care_event_id: "evt_2", requires_match: true, enabled: true },
      alternatives: [
        { action: "choose_entry", care_event_id: "evt_3", patient_id: "pat_1", period_start_date: "01.07.26", period_end_date: "31.07.26", leistungsmonat: "072026", source_invoice_number: null, billed_cents: 9000 },
        { action: "choose_entry", care_event_id: "evt_4", patient_id: "pat_1", period_start_date: "01.09.26", period_end_date: "30.09.26", leistungsmonat: "092026", source_invoice_number: null, billed_cents: 9000 },
        { action: "dismiss", reason_text: "Jahresbetrag ausgeschöpft" },
      ],
    })
  )
  assert.equal(card.primary.requiresMatch, true)
  assert.equal(card.primary.careEventId, "evt_2")
  assert.deepEqual(card.secondary.map((a) => a.label), ["Andere Leistung wählen", "Ohne Rechnung abschließen"])
  assert.deepEqual(card.secondary[0].entries?.map((e) => e.care_event_id), ["evt_3", "evt_4"])
})

test("choose_entry as the suggestion carries the entries in its own pick list", () => {
  const card = caseCard(
    rzhCase({
      case_type: "several_entries",
      suggestion: { action: "choose_entry", requires_match: true, enabled: true },
      alternatives: [
        { action: "choose_entry", care_event_id: "evt_3", patient_id: "pat_1", period_start_date: "01.07.26", period_end_date: "31.07.26", leistungsmonat: "072026", source_invoice_number: null, billed_cents: 900 },
        { action: "dismiss", reason_text: "x" },
      ],
    })
  )
  assert.equal(card.primary.kind, "choose_entry")
  assert.deepEqual(card.primary.entries?.map((e) => e.care_event_id), ["evt_3"])
  assert.deepEqual(card.secondary.map((a) => a.kind), ["dismiss"])
  assert.equal(nbsp(card.title), "Zu welcher Leistung von Beispiel, Erika gehört die Absetzung über 31,50 € für August 2026?")
})

test("amount mismatch: pick the entry from the patient's list, with a warning", () => {
  const card = caseCard(rzhCase({ case_type: "amount_mismatch", suggestion: { action: "choose_entry", requires_match: true, enabled: true } }))
  assert.equal(card.primary.kind, "choose_entry")
  assert.deepEqual(card.primary.entries, [])
  assert.equal(card.note?.tone, "warning")
})

test("patient not found: one namesake without a number is the main button, create and dismiss are links", () => {
  const card = caseCard(
    rzhCase(
      {
        case_type: "patient_not_found",
        patient_id: null,
        display_name: "Unbekannt, Roswitha",
        suggestion: {
          action: "set_insurance_number",
          patient_id: "pat_9",
          display_name: "Unbekannt, Roswitha",
          insurance_number: "Z900000199",
          current_insurance_number: null,
          requires_match: true,
          enabled: true,
        },
        alternatives: [
          { action: "create_patient", name: "Unbekannt, Roswitha", insurance_number: "Z900000199" },
          { action: "dismiss", reason_text: "Jahresbetrag ausgeschöpft" },
        ],
      },
      { patient_name_raw: "UNBEKANNT, ROSWITHA", billed_cents: null, paid_by_kasse_cents: null }
    )
  )
  assert.equal(card.title, "Welcher Patient ist Unbekannt, Roswitha?")
  assert.equal(card.primary.kind, "set_insurance_number")
  assert.equal(card.primary.label, "Versicherungsnummer bei Unbekannt, Roswitha eintragen und zuordnen")
  assert.equal(card.primary.patientId, "pat_9")
  assert.equal(card.primary.insuranceNumber, "Z900000199")
  assert.deepEqual(card.secondary.map((a) => a.label), ["Patient anlegen", "Ohne Rechnung abschließen"])
  assert.equal(card.secondary[0].insuranceNumber, "Z900000199")
  assert.equal(card.note?.text, "Kein Patient hat die Versicherungsnummer aus der RZH-Datei.")
})

test("patient not found, several namesakes: the namesakes are the pick list of the main button", () => {
  const card = caseCard(
    rzhCase({
      case_type: "patient_not_found",
      suggestion: { action: "choose_patient", requires_match: true, enabled: true },
      alternatives: [
        { action: "set_insurance_number", patient_id: "pat_8", display_name: "Muster, Anna", insurance_number: "Z1", current_insurance_number: "Y1" },
        { action: "set_insurance_number", patient_id: "pat_9", display_name: "Muster, Anna", insurance_number: "Z1", current_insurance_number: null },
        { action: "create_patient", name: "Muster, Anna", insurance_number: "Z1" },
        { action: "dismiss", reason_text: "x" },
      ],
    })
  )
  assert.equal(card.primary.kind, "choose_patient")
  assert.deepEqual(card.primary.patients?.map((p) => [p.patientId, p.insuranceNumber, p.currentInsuranceNumber]), [
    ["pat_8", "Z1", "Y1"],
    ["pat_9", "Z1", null],
  ])
  assert.deepEqual(card.secondary.map((a) => a.kind), ["create_patient", "dismiss"])
})

test("several profiles with one confirm suggestion: other profiles under 'Anderen Patienten wählen'", () => {
  const card = caseCard(
    rzhCase({
      case_type: "several_profiles",
      patient_id: "pat_1",
      suggestion: { action: "confirm_private_amount", care_event_id: "evt_1", requires_match: true, enabled: true },
      alternatives: [
        { action: "choose_patient", patient_id: "pat_1", display_name: "Beispiel, Erika" },
        { action: "choose_patient", patient_id: "pat_2", display_name: "Beispiel, Erik" },
      ],
    })
  )
  assert.deepEqual(card.secondary.map((a) => a.label), ["Anderen Patienten wählen"])
  assert.deepEqual(card.secondary[0].patients?.map((p) => p.patientId), ["pat_2"])
  assert.equal(card.note?.tone, "warning")
})

test("name differs: the name in the file is a fact, any patient can be picked", () => {
  const card = caseCard(
    rzhCase(
      { case_type: "name_differs", alternatives: [{ action: "choose_patient" }, { action: "dismiss", reason_text: "x" }] },
      { patient_name_raw: "BEISPIEL-NEU, ERIKA", name_check: "differs" }
    )
  )
  assert.equal(nbsp(card.primary.label), "Ja, das ist Beispiel, Erika: zahlt 31,50 € für August 2026 selbst")
  assert.deepEqual(card.facts.at(-1), { label: "Name in der RZH-Datei", value: "Beispiel-Neu, Erika" })
  assert.deepEqual(card.secondary.map((a) => a.label), ["Anderen Patienten wählen", "Ohne Rechnung abschließen"])
  assert.deepEqual(card.secondary[0].patients, [])
})

test("name differs, other patient: a matched case is re-matched, never given the number on a second patient (B2)", () => {
  const rzhNumber = "X100000001"
  // Matched (name_differs): a patient without the number cannot get it written on.
  assert.equal(patientPickPath({ matched: true, rzhNumber, fromChoices: null, pickedNumber: "" }), "wrong_number")
  assert.equal(patientPickPath({ matched: true, rzhNumber, fromChoices: null, pickedNumber: null }), "wrong_number")
  assert.equal(patientPickPath({ matched: true, rzhNumber, fromChoices: null, pickedNumber: "Y200000002" }), "wrong_number")
  assert.equal(patientPickPath({ matched: true, rzhNumber, fromChoices: { setsNumber: true }, pickedNumber: null }), "wrong_number")
  // A second profile with the same number: re-match the case to it (POST /match).
  assert.equal(patientPickPath({ matched: true, rzhNumber, fromChoices: null, pickedNumber: "x10 0000001" }), "match")
  assert.equal(patientPickPath({ matched: true, rzhNumber, fromChoices: { setsNumber: false }, pickedNumber: null }), "match")
  // Unmatched (patient not found): writing the number onto the picked patient stays possible.
  assert.equal(patientPickPath({ matched: false, rzhNumber, fromChoices: null, pickedNumber: "" }), "set_number")
  assert.equal(patientPickPath({ matched: false, rzhNumber, fromChoices: { setsNumber: true }, pickedNumber: null }), "set_number")
  assert.equal(patientPickPath({ matched: false, rzhNumber, fromChoices: null, pickedNumber: "Y200000002" }), "wrong_number")
  // A text row without a number matches by the original invoice number.
  assert.equal(patientPickPath({ matched: true, rzhNumber: null, fromChoices: null, pickedNumber: "" }), "match")
})

test("Enter answers once: a held key (auto-repeat) never confirms the next case (B3)", () => {
  assert.equal(answersOnEnter({ key: "Enter", repeat: false }), true)
  assert.equal(answersOnEnter({ key: "Enter", repeat: true }), false)
  assert.equal(answersOnEnter({ key: " ", repeat: false }), false)
})

test("entry not found: wait, with the import hint when that month has no Entlastungsleistung", () => {
  const card = caseCard(
    rzhCase(
      { case_type: "entry_not_found", suggestion: { action: "wait", requires_match: true, enabled: true }, alternatives: [{ action: "dismiss", reason_text: "x" }] },
      { entlastung_month_imported: false }
    )
  )
  assert.equal(card.primary.kind, "wait")
  assert.equal(card.primary.label, "Später erneut prüfen")
  assert.equal(
    card.note?.text,
    "Für August 2026 ist keine Entlastungsleistung von Beispiel, Erika importiert. Importieren Sie die Abrechnungsdatei für August 2026."
  )
  assert.deepEqual(card.secondary.map((a) => a.kind), ["dismiss"])
})

test("dismiss suggestions: the reason is prefilled; already invoiced names the invoice", () => {
  const card = caseCard(
    rzhCase(
      { case_type: "already_invoiced", suggestion: { action: "dismiss", reason_text: "Rechnung 900032 besteht" }, alternatives: [] },
      { invoice_number: 900032 }
    )
  )
  assert.equal(card.primary.kind, "dismiss")
  assert.equal(card.primary.reasonText, "Rechnung 900032 besteht")
  assert.equal(nbsp(card.title), "Absetzung über 31,50 € für Beispiel, Erika (August 2026) ohne Rechnung abschließen?")
  assert.match(card.note?.text ?? "", /^Rechnung 900032 für diese Leistung ist bereits ausgestellt/)
})

test("Nichtzahlung: the Kasse can still pay", () => {
  const card = caseCard(rzhCase({ reason_code: "NONPAYMENT_COLLECTION" }))
  assert.equal(card.note?.text, "Die Kasse kann noch nachzahlen.")
  assert.equal(card.facts.find((f) => f.label === "Grund laut RZH")?.value, "Nichtzahlung/Mahnung")
})

test("doneText names patient, amount and month", () => {
  const card = caseCard(rzhCase())
  assert.equal(nbsp(doneText(card, "confirm")), "Bestätigt: Beispiel, Erika zahlt 31,50 € für August 2026 selbst.")
  assert.equal(nbsp(doneText(card, "dismiss")), "Absetzung über 31,50 € für Beispiel, Erika (August 2026) ohne Rechnung abgeschlossen.")
  assert.match(nbsp(doneText(card, "match")), /zugeordnet\. Es wurden keine Beträge geändert\.$/)
})

function item(overrides: Partial<ReconciliationItem> = {}): ReconciliationItem {
  return {
    reconciliation_item_id: "ri_7",
    section_type: "patient",
    reason_code: "ENTITLEMENT_EXHAUSTED",
    amount_cents: -2000,
    match_status: "matched",
    match_method: "auto",
    patient_id: "pat_1",
    patient_name: "Beispiel, Erika",
    matched_care_event_id: "evt_1",
    candidate_care_event_ids: null,
    apply_status: "not_applied",
    service_period_start: "01.09.26",
    service_period_end: "30.09.26",
    original_invoice_number: null,
    created_at: null,
    last_observed_batch_id: "b2",
    patient_name_raw: "BEISPIEL, ERIKA",
    insurance_number: "X100000001",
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

test("A2/A3 are only reported: they become one-click dismiss cases with the backend's reason", () => {
  const data = casesResponse({
    cases: [rzhCase()],
    auto_settled: [
      { rule: "A2", reconciliation_item_id: "ri_7", related_item_id: "ri_8", action: "dismiss", reason_text: "Kasse hat nachgezahlt (Gutschrift)", closes_case: true, applied: false },
      { rule: "A4", reconciliation_item_id: "ri_1", action: "match", care_event_id: "evt_1", closes_case: false, applied: false },
      { rule: "A3", reconciliation_item_id: "ri_missing", action: "dismiss", reason_text: "Bereits am 01.12.2026 entschieden", closes_case: true, applied: false },
    ],
  })
  assert.equal(needsItemsForAutoCases(data), true)
  const cases = stepCases(data, [item()])
  assert.deepEqual(cases.map((c) => c.reconciliation_item_id), ["ri_1", "ri_7"])
  const auto = cases[1]
  assert.equal(auto.case_type, "gutschrift_cancels")
  assert.equal(auto.leistungsmonat, "092026")
  assert.equal(auto.amount_cents, 2000)
  const card = caseCard(auto)
  assert.equal(card.primary.kind, "dismiss")
  assert.equal(card.primary.reasonText, "Kasse hat nachgezahlt (Gutschrift)")
  assert.equal(card.note?.text, "Die Kasse hat diesen Betrag mit einer Gutschrift nachgezahlt.")
  // Applied rows (backend step 3) are no case any more.
  assert.equal(autoSettledCase({ rule: "A2", reconciliation_item_id: "ri_7", action: "dismiss", closes_case: true, applied: true }, item()), null)
  assert.equal(needsItemsForAutoCases(casesResponse()), false)
})

test("result line: files, Absetzungen, decided and what needs her, with correct plurals", () => {
  assert.equal(
    resultLine(casesResponse(), 3),
    "Abrechnungsdatei November 2026 ausgewertet · 12 Absetzungen · 9 entschieden · 3 brauchen Sie"
  )
  const two = casesResponse({
    files: [...casesResponse().files, { ...casesResponse().files[0], import_id: "i2", batch_id: "b2" }],
    counts: { absetzungen: 1, decided: 0, open: 1, auto_settled: 0, cases: 1 },
  })
  assert.equal(resultLine(two, 1), "2 Abrechnungsdateien November 2026 ausgewertet · 1 Absetzung · 1 braucht Sie")
  assert.equal(resultLine(casesResponse({ files: [] }), 0), "Für November 2026 ist noch keine Abrechnungsdatei ausgewertet.")
  const incomplete = casesResponse({ files: [{ ...casesResponse().files[0], parse_status: "incomplete" }] })
  assert.match(resultLine(incomplete, 0), /^Abrechnungsdatei November 2026 erfasst · 12 Absetzungen · 9 entschieden$/)
})

test("currentIndex wraps after decided cases and skips", () => {
  assert.equal(currentIndex(0, 3), 0)
  assert.equal(currentIndex(3, 3), 0)
  assert.equal(currentIndex(2, 2), 0)
  assert.equal(currentIndex(5, 0), 0)
  assert.equal(monthLabel("082026"), "August 2026")
  assert.equal(monthLabel("132026"), null)
})

test("file names without the stored uuid (R3)", async () => {
  const { batchFileName, storedFileDisplayName } = await import("./rzh-cases.ts")
  assert.equal(storedFileDisplayName("November_0123456789abcdef0123456789abcdef.pdf"), "November.pdf")
  assert.equal(storedFileDisplayName("Teil 2.pdf"), "Teil 2.pdf")
  assert.equal(batchFileName({ display_name: "Abrechnung November.pdf", source_file_name: "x_0123456789abcdef0123456789abcdef.pdf" }), "Abrechnung November.pdf")
  assert.equal(batchFileName({ display_name: null, source_file_name: "x_0123456789abcdef0123456789abcdef.pdf" }), "x.pdf")
})
