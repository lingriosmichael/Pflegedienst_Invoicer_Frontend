// Run with `npm test` (node --test, Node ≥ 22.18 strips the types).
import { test } from "node:test"
import assert from "node:assert/strict"

import { PartialSaveError, savePatient, type SavePatientCalls } from "./save-patient.ts"
import type { PatientWrite } from "./api.ts"

const PATIENT = { name: "Test Patient", include_service_packet: true } as PatientWrite

/** Stubbed API calls that record their order; `fail` names the call that rejects. */
function stubs(fail?: "updatePatient" | "setPacketStart") {
  const log: string[] = []
  const calls: SavePatientCalls = {
    updatePatient: async (id) => {
      log.push(`updatePatient ${id}`)
      if (fail === "updatePatient") throw new Error("Patient konnte nicht gespeichert werden.")
      return { status: "ok" }
    },
    setPacketStart: async (id, month, reason) => {
      log.push(`setPacketStart ${id} ${month} ${reason}`)
      if (fail === "setPacketStart") throw new Error("Der Startmonat kann nur vorverlegt werden (bisher 11/2026).")
      return { status: "ok" }
    },
  }
  return { log, calls }
}

test("set_start: start month first, then the patient", async () => {
  const { log, calls } = stubs()
  await savePatient("pat_a", PATIENT, { kind: "set_start", month: "102026", reason: "Vertrag ab Oktober" }, calls)
  assert.deepEqual(log, ["setPacketStart pat_a 102026 Vertrag ab Oktober", "updatePatient pat_a"])
})

test("set_start: a refused start month saves nothing", async () => {
  const { log, calls } = stubs("setPacketStart")
  await assert.rejects(
    savePatient("pat_a", PATIENT, { kind: "set_start", month: "122026", reason: "x" }, calls),
    (e: unknown) => !(e instanceof PartialSaveError) && /nur vorverlegt/.test((e as Error).message)
  )
  assert.deepEqual(log, ["setPacketStart pat_a 122026 x"])
})

test("set_start: start saved, patient PUT failed → partial error", async () => {
  const { log, calls } = stubs("updatePatient")
  await assert.rejects(
    savePatient("pat_a", PATIENT, { kind: "set_start", month: "102026", reason: "x" }, calls),
    (e: unknown) =>
      e instanceof PartialSaveError &&
      e.message ===
        "Der Startmonat des Leistungspakets wurde gespeichert, die übrigen Angaben nicht. Patient konnte nicht gespeichert werden."
  )
  assert.deepEqual(log, ["setPacketStart pat_a 102026 x", "updatePatient pat_a"])
})

test("other actions: only the patient PUT", async () => {
  for (const packet of [
    { kind: "none" },
    { kind: "switch_on", month: "112026" },
    { kind: "switch_off", month: "122026", reason: "Kündigung" },
  ] as const) {
    const { log, calls } = stubs()
    await savePatient(7, PATIENT, packet, calls)
    assert.deepEqual(log, ["updatePatient 7"])
  }
})

test("other actions: a failed PUT is passed through unchanged", async () => {
  const { calls } = stubs("updatePatient")
  await assert.rejects(
    savePatient(7, PATIENT, { kind: "none" }, calls),
    (e: unknown) => !(e instanceof PartialSaveError) && (e as Error).message === "Patient konnte nicht gespeichert werden."
  )
})
