// Saving an edited patient: the patient fields and, when needed, the
// Leistungspaket start month (two backend calls). Covered by
// save-patient.test.ts (`npm test`) with stubbed calls.
//
// Order matters for `set_start`: the start month goes first. If the patient PUT
// ran first, the backend would see the packet switched on without a start
// month (a history that ends "off") and write its own switch-on entry with the
// default month and no reason; the chosen month would then be refused or a
// month nobody chose would be charged. With the start month saved first, the
// following PUT finds history and toggle in agreement and leaves the history
// alone.

import type { PatientWrite } from "./api.ts"
import type { PacketAction } from "./service-packet.ts"

export interface SavePatientCalls {
  updatePatient: (id: string | number, patient: PatientWrite) => Promise<unknown>
  setPacketStart: (id: string | number, month: string, reason: string) => Promise<unknown>
}

/** The start month was saved, the other fields were not. The list must be refreshed. */
export class PartialSaveError extends Error {
  constructor(message: string) {
    super(message)
    this.name = "PartialSaveError"
  }
}

export async function savePatient(
  id: string | number,
  patient: PatientWrite,
  packet: PacketAction,
  calls: SavePatientCalls
): Promise<void> {
  if (packet.kind !== "set_start") {
    await calls.updatePatient(id, patient)
    return
  }
  // Fails as a whole: nothing is saved yet.
  await calls.setPacketStart(id, packet.month, packet.reason)
  try {
    await calls.updatePatient(id, patient)
  } catch (e) {
    const detail = e instanceof Error ? e.message : ""
    throw new PartialSaveError(
      `Der Startmonat des Leistungspakets wurde gespeichert, die übrigen Angaben nicht. ${detail}`.trim()
    )
  }
}
