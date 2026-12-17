// Run with `npm test` (node --test, Node ≥ 22.18 strips the types).
import { test } from "node:test"
import assert from "node:assert/strict"

import {
  birthdateFromInput,
  birthdateToInput,
  birthdateToSave,
  unreadableBirthdate,
  formatBirthdate,
  packetDisplay,
  linkedStartMonth,
  patientPacketHref,
  defaultLastChargedMonth,
  defaultStartMonth,
  lastChargedMonthOptions,
  packetAction,
  parsePacketBlock,
  reasonRequired,
  startMonthOptions,
  startOptionsFor,
  stopMonthFor,
} from "./service-packet.ts"

// 17 Dec 2026: the month being billed is November 2026.
const NOW = new Date(2026, 11, 17)

test("defaults: start = month being billed, last charged = month before the current one", () => {
  assert.equal(defaultStartMonth(NOW), "112026")
  assert.equal(defaultLastChargedMonth(NOW), "112026")
  // The API's stop month is the first month without the packet: the current month.
  assert.equal(stopMonthFor(defaultLastChargedMonth(NOW)), "122026")
  assert.equal(stopMonthFor("122026"), "012027")
})

test("month options never offer a future month", () => {
  const start = startMonthOptions(NOW)
  assert.equal(start[0], "122026")
  assert.equal(start.length, 36)
  assert.equal(start.at(-1), "012024")
  const last = lastChargedMonthOptions(null, NOW)
  assert.equal(last[0], "112026")
  // Not before the start month.
  assert.deepEqual(lastChargedMonthOptions("092026", NOW), ["112026", "102026", "092026", "082026"])
  // Started in the current month: only "nothing charged" is left.
  assert.deepEqual(lastChargedMonthOptions("122026", NOW), ["112026"])
})

test("start options: an active packet with a start month can only move earlier", () => {
  assert.equal(startOptionsFor({ include_service_packet: true, service_packet_since: "082026" }, NOW)[0], "082026")
  assert.equal(startOptionsFor({ include_service_packet: true, service_packet_start_needed: true }, NOW)[0], "122026")
  assert.equal(startOptionsFor(null, NOW)[0], "122026")
})

test("switching on: month and, only for an earlier month, a reason", () => {
  const off = { include_service_packet: false }
  assert.deepEqual(packetAction(off, { enabled: true, month: "112026", reason: "" }), { kind: "switch_on", month: "112026" })
  assert.equal(reasonRequired(off, { enabled: true, month: "112026", reason: "" }, NOW), false)
  assert.equal(reasonRequired(off, { enabled: true, month: "122026", reason: "" }, NOW), false)
  assert.equal(reasonRequired(off, { enabled: true, month: "092026", reason: "" }, NOW), true)
  assert.deepEqual(packetAction(off, { enabled: true, month: "092026", reason: " Vertrag ab September " }), {
    kind: "switch_on",
    month: "092026",
    reason: "Vertrag ab September",
  })
  // New patient.
  assert.deepEqual(packetAction(null, { enabled: true, month: "112026", reason: "" }), { kind: "switch_on", month: "112026" })
  assert.deepEqual(packetAction(null, { enabled: false, month: "112026", reason: "" }), { kind: "none" })
})

test("switching off: the API gets the first month without the packet", () => {
  const on = { include_service_packet: true, service_packet_since: "052026" }
  assert.deepEqual(packetAction(on, { enabled: false, month: "112026", reason: "" }), { kind: "switch_off", month: "122026" })
  assert.equal(reasonRequired(on, { enabled: false, month: "112026", reason: "" }, NOW), false)
  assert.equal(reasonRequired(on, { enabled: false, month: "102026", reason: "" }, NOW), true)
})

test("toggle off but history still on: unticked box writes the stop month", () => {
  const mismatch = { include_service_packet: false, service_packet_start_needed: true }
  assert.deepEqual(packetAction(mismatch, { enabled: false, month: "112026", reason: "" }), { kind: "switch_off", month: "122026" })
  // Ticking it instead: the saved toggle matches the history, nothing else to send.
  assert.deepEqual(packetAction(mismatch, { enabled: true, month: "112026", reason: "" }), { kind: "none" })
})

test("packet stays on: start month missing or moved earlier uses the start endpoint", () => {
  const undecided = { include_service_packet: true, service_packet_start_needed: true }
  assert.deepEqual(packetAction(undecided, { enabled: true, month: "112026", reason: "laut Vertrag" }), {
    kind: "set_start",
    month: "112026",
    reason: "laut Vertrag",
  })
  // The start endpoint always needs a reason.
  // No known start: a reason only for a month before the default (backend section 40).
  assert.equal(reasonRequired(undecided, { enabled: true, month: "112026", reason: "" }, NOW), false)
  assert.equal(reasonRequired(undecided, { enabled: true, month: "102026", reason: "" }, NOW), true)

  const on = { include_service_packet: true, service_packet_since: "082026" }
  assert.deepEqual(packetAction(on, { enabled: true, month: "082026", reason: "" }), { kind: "none" })
  assert.equal(reasonRequired(on, { enabled: true, month: "082026", reason: "" }, NOW), false)
  assert.equal(packetAction(on, { enabled: true, month: "062026", reason: "x" }).kind, "set_start")
  assert.equal(reasonRequired(on, { enabled: true, month: "062026", reason: "" }, NOW), true)
})

test("409 detail: patient ids for a missing start month", () => {
  const detail =
    "Leistungspaket: Startmonat fehlt oder passt nicht zum Schalter bei 3 Patient(en), Patienten-IDs: pat_092bb3f1d1f8, pat_1a, 17. " +
    "Bitte zuerst den Startmonat des Leistungspakets beim Patienten festlegen; danach können die Rechnungen für 12/2026 erstellt werden."
  assert.deepEqual(parsePacketBlock(detail), { kind: "start_missing", patientIds: ["pat_092bb3f1d1f8", "pat_1a", "17"] })
})

test("409 detail: issued invoice without packet", () => {
  const detail =
    "Leistungspaket für 1 Patient (Patienten-ID pat_abc), 11/2026: Die SGB-XI-Rechnung ist bereits ausgestellt und " +
    "enthält kein Leistungspaket. Sie wird nicht geändert; bitte als Korrektur klären."
  assert.deepEqual(parsePacketBlock(detail), { kind: "issued_without_packet", patientIds: ["pat_abc"] })
})

test("other errors are not packet blocks", () => {
  assert.equal(parsePacketBlock("Uploaded PDF changed; prepare a new import"), null)
  assert.equal(parsePacketBlock(""), null)
  assert.equal(parsePacketBlock(undefined), null)
})

test("birthdate: stored German or ISO dates prefill the date input", () => {
  assert.equal(birthdateToInput("03.04.1941", NOW), "1941-04-03")
  assert.equal(birthdateToInput("3.4.1941", NOW), "1941-04-03")
  assert.equal(birthdateToInput("1941-04-03", NOW), "1941-04-03")
  assert.equal(birthdateToInput("03.04.41", NOW), "1941-04-03")
  assert.equal(birthdateToInput("03.04.05", NOW), "2005-04-03")
  assert.equal(birthdateToInput("", NOW), "")
  assert.equal(birthdateToInput("unbekannt", NOW), "")
  assert.equal(birthdateFromInput("1941-04-03"), "03.04.1941")
  assert.equal(birthdateFromInput(""), "")
})

test("birthdate display: always TT.MM.JJJJ", () => {
  assert.equal(formatBirthdate("1941-04-03", NOW), "03.04.1941")
  assert.equal(formatBirthdate("03.04.41", NOW), "03.04.1941")
  assert.equal(formatBirthdate("", NOW), "–")
  assert.equal(formatBirthdate("unbekannt", NOW), "unbekannt")
})

test("packet display for the list", () => {
  assert.deepEqual(packetDisplay({ include_service_packet: false }), { kind: "off" })
  assert.deepEqual(packetDisplay({ include_service_packet: true, service_packet_since: "112026" }), { kind: "since", month: "112026" })
  assert.deepEqual(packetDisplay({ include_service_packet: true, service_packet_start_needed: true }), { kind: "start_missing" })
  assert.deepEqual(packetDisplay({ include_service_packet: false, service_packet_start_needed: true }), { kind: "stop_missing" })
})

test("Patient öffnen link", () => {
  assert.equal(patientPacketHref("pat_1a"), "/patients?patient=pat_1a&feld=leistungspaket")
  assert.equal(patientPacketHref(17), "/patients?patient=17&feld=leistungspaket")
  assert.equal(patientPacketHref("pat_a", "102026"), "/patients?patient=pat_a&feld=leistungspaket&monat=102026")
})

test("Patient öffnen link: blocked month as start default", () => {
  // NOW is 17 Dec 2026: an older month being billed is kept, a future or broken one ignored.
  assert.equal(linkedStartMonth("102026", NOW), "102026")
  assert.equal(linkedStartMonth("122026", NOW), "122026")
  assert.equal(linkedStartMonth("012027", NOW), null)
  assert.equal(linkedStartMonth("132026", NOW), null)
  assert.equal(linkedStartMonth("", NOW), null)
  assert.equal(linkedStartMonth(null, NOW), null)
})

test("packet block from the structured 409: names travel with it", async () => {
  const { packetBlockFromError, packetBlockFromPatients } = await import("./service-packet.ts")
  const error = Object.assign(new Error("Leistungspaket: Startmonat fehlt … Patienten-IDs: pat_a, 17. Bitte …"), {
    body: { code: "packet_start_missing", patients: [{ patient_id: "pat_a", patient_name: "Beispiel, Erika" }, { patient_id: 17, patient_name: "" }] },
  })
  assert.deepEqual(packetBlockFromError(error), {
    kind: "start_missing",
    patientIds: ["pat_a", "17"],
    names: { pat_a: "Beispiel, Erika" },
  })
  const issued = Object.assign(new Error("Leistungspaket für 1 Patient (Patienten-ID pat_b), 11/2026: …"), {
    body: { code: "packet_issued_without_packet", patients: [{ patient_id: "pat_b", patient_name: "Erfunden, Gerhard" }] },
  })
  assert.equal(packetBlockFromError(issued)?.kind, "issued_without_packet")
  // Older backend: the sentence only.
  assert.deepEqual(packetBlockFromError(new Error("Leistungspaket: … Patienten-IDs: pat_c. Bitte")), { kind: "start_missing", patientIds: ["pat_c"] })
  assert.equal(packetBlockFromError(new Error("Something else")), null)
  assert.equal(packetBlockFromError("not an error"), null)
  // GET /sgbxi-invoices/drafts: packet_start_missing
  assert.equal(packetBlockFromPatients([]), null)
  assert.deepEqual(packetBlockFromPatients([{ patient_id: "pat_a", patient_name: "Beispiel, Erika" }])?.names, { pat_a: "Beispiel, Erika" })
})

test("only a 409 is read as a Leistungspaket block (review PR 6, nit 5)", async () => {
  const { packetBlockFromError } = await import("./service-packet.ts")
  const sentence = "Leistungspaket: Startmonat fehlt … Patienten-IDs: pat_c. Bitte"
  assert.equal(packetBlockFromError(Object.assign(new Error(sentence), { status: 422 })), null)
  assert.deepEqual(packetBlockFromError(Object.assign(new Error(sentence), { status: 409 })), { kind: "start_missing", patientIds: ["pat_c"] })
})

test("a flagged patient with an unreadable birthdate keeps 'Angaben prüfen' on save (pr6 #6)", () => {
  const flagged = { birthdate: "unbekannt", needs_review: true }
  assert.equal(birthdateToInput(flagged.birthdate, NOW), "")
  // Untouched field: the stored text goes back; the backend keeps the flag for an invalid date.
  assert.equal(birthdateToSave("", flagged, NOW), "unbekannt")
  assert.equal(unreadableBirthdate(flagged, NOW), "unbekannt")
  // A date entered: sent in the import's format, the flag clears.
  assert.equal(birthdateToSave("1941-04-03", flagged, NOW), "03.04.1941")
  // Not flagged: an unknown format is kept as stored, and the form shows no hint.
  assert.equal(birthdateToSave("", { birthdate: "irgendwas" }, NOW), "irgendwas")
  assert.equal(unreadableBirthdate({ birthdate: "irgendwas", needs_review: false }, NOW), null)
  // Unchanged readable date: back as stored.
  assert.equal(birthdateToSave("1941-04-03", { birthdate: "3.4.41" }, NOW), "3.4.41")
})
