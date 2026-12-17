// Leistungspaket (€40) start and stop month in the patient form, and the
// backend's 409 that blocks a billing month. Pure; covered by
// service-packet.test.ts (`npm test`).
//
// Rule (project_context §5.6, backend app/service_packet_periods.py, Michael,
// 16 Dec 2026): staff choose the start month, default the Abrechnungsmonat
// being billed (previous calendar month); the stop month is the first month
// without the packet, default the current calendar month. A month earlier than
// the default needs a logged reason; a future month is refused.
//
// The form shows the stop as the last charged month ("bis einschließlich"),
// so its default is the previous calendar month; the API gets that month + 1.

import { compareBillingMonths, currentBillingMonth, isBillingMonth, shiftBillingMonth } from "./billing-month.ts"

/** How far back the month selects reach. */
const MONTH_RANGE = 36

/** Months from `newest` back `count - 1` months, newest first; never below `oldest`. */
export function monthsDownFrom(newest: string, count = MONTH_RANGE, oldest?: string): string[] {
  const months: string[] = []
  for (let i = 0; i < count; i++) {
    const month = shiftBillingMonth(newest, -i)
    if (oldest && compareBillingMonths(month, oldest) < 0) break
    months.push(month)
  }
  return months
}

/** Default start month: the Abrechnungsmonat being billed (previous calendar month). */
export function defaultStartMonth(now: Date = new Date()): string {
  return shiftBillingMonth(currentBillingMonth(now), -1)
}

/** Default last charged month: the month before the default stop month (current calendar month). */
export function defaultLastChargedMonth(now: Date = new Date()): string {
  return shiftBillingMonth(currentBillingMonth(now), -1)
}

/** The API's stop month (first month without the packet) for a last charged month. */
export function stopMonthFor(lastCharged: string): string {
  return shiftBillingMonth(lastCharged, 1)
}

/** Start months offered: up to the current calendar month (never a future one). */
export function startMonthOptions(now: Date = new Date()): string[] {
  return monthsDownFrom(currentBillingMonth(now))
}

/**
 * Last charged months offered: up to the previous calendar month (the stop
 * month may not be in the future), and down to the month before the start
 * month when known (stop month = start month: nothing charged).
 */
export function lastChargedMonthOptions(since: string | null | undefined, now: Date = new Date()): string[] {
  return monthsDownFrom(defaultLastChargedMonth(now), MONTH_RANGE, since ? shiftBillingMonth(since, -1) : undefined)
}

export function isEarlier(month: string, than: string): boolean {
  return compareBillingMonths(month, than) < 0
}

/** Patient fields the packet section reads. */
export interface PacketState {
  include_service_packet: boolean
  service_packet_since?: string | null
  service_packet_start_needed?: boolean
}

/**
 * What saving the form has to do about the packet.
 *
 * - `none`: nothing changes.
 * - `switch_on` / `switch_off`: PUT/POST /patient with `service_packet_month`
 *   (start month, or stop month) and, for an earlier month, the reason.
 * - `set_start`: the packet stays on, but the start month is missing (profile
 *   flagged before the history existed) or moved earlier: PUT
 *   /patient/{id}/service-packet-start, which always needs a reason.
 */
export type PacketAction =
  | { kind: "none" }
  | { kind: "switch_on"; month: string; reason?: string }
  | { kind: "switch_off"; month: string; reason?: string }
  | { kind: "set_start"; month: string; reason: string }

/**
 * Whether the stored state counts as "on" for the form. A profile whose
 * toggle is off but whose history still ends "on" needs a stop month, so it
 * counts as on: saving it with the box unticked writes the stop.
 */
export function wasOn(patient: PacketState | null | undefined): boolean {
  if (!patient) return false
  if (patient.include_service_packet) return true
  return !!patient.service_packet_start_needed
}

export interface PacketFormInput {
  enabled: boolean
  /** Start month (box ticked) or last charged month (box unticked). */
  month: string
  reason: string
}

/** True when the form must ask for a reason. */
export function reasonRequired(patient: PacketState | null | undefined, input: PacketFormInput, now: Date = new Date()): boolean {
  const action = packetAction(patient, input)
  if (action.kind === "set_start") {
    // Backend rule (section 40): without a known start only a month before the default needs a reason;
    // moving a known start earlier always does.
    return patient?.service_packet_since ? true : isEarlier(action.month, defaultStartMonth(now))
  }
  if (action.kind === "switch_on") return isEarlier(action.month, defaultStartMonth(now))
  if (action.kind === "switch_off") return isEarlier(input.month, defaultLastChargedMonth(now))
  return false
}

export function packetAction(patient: PacketState | null | undefined, input: PacketFormInput): PacketAction {
  const reason = input.reason.trim()
  const before = wasOn(patient)
  if (input.enabled && !before) {
    return { kind: "switch_on", month: input.month, ...(reason ? { reason } : {}) }
  }
  if (!input.enabled && before) {
    return { kind: "switch_off", month: stopMonthFor(input.month), ...(reason ? { reason } : {}) }
  }
  if (input.enabled && patient) {
    // Toggle off but history on: ticking the box makes them agree again.
    if (!patient.include_service_packet) return { kind: "none" }
    const since = patient.service_packet_since
    if (patient.service_packet_start_needed || !since) return { kind: "set_start", month: input.month, reason }
    if (isEarlier(input.month, since)) return { kind: "set_start", month: input.month, reason }
  }
  return { kind: "none" }
}

// -- the 409 that blocks preparing or issuing a month ------------------------------

export type PacketBlockKind = "start_missing" | "issued_without_packet"

export interface PacketBlock {
  kind: PacketBlockKind
  patientIds: string[]
  /**
   * Names by patient id, when the backend sent them (structured 409,
   * `packet_start_missing` of GET /sgbxi-invoices/drafts). Without them the
   * alert looks the names up in the patient list.
   */
  names?: Record<string, string>
}

/** Structured fields of the Leistungspaket 409 (backend app/invoice_issuance.py). */
const PACKET_CODES: Record<string, PacketBlockKind> = {
  packet_start_missing: "start_missing",
  packet_issued_without_packet: "issued_without_packet",
}

interface NamedPatient {
  patient_id: string | number
  patient_name?: string | null
}

function namesOf(patients: NamedPatient[]): Record<string, string> {
  const names: Record<string, string> = {}
  for (const patient of patients) {
    if (patient.patient_name) names[String(patient.patient_id)] = patient.patient_name
  }
  return names
}

/** A "start month missing" block from the drafts list; null when nothing blocks the month. */
export function packetBlockFromPatients(patients: NamedPatient[] | null | undefined): PacketBlock | null {
  if (!patients?.length) return null
  return { kind: "start_missing", patientIds: patients.map((p) => String(p.patient_id)), names: namesOf(patients) }
}

/**
 * The Leistungspaket 409 from a failed prepare or issue-all: the structured
 * body (`code`, `patients` with names) when present, else the German sentence.
 */
export function packetBlockFromError(error: unknown): PacketBlock | null {
  if (!(error instanceof Error)) return null
  // Only the 409 is a Leistungspaket block (review PR 6, nit 5); errors without a status are parsed as before.
  const status = (error as { status?: unknown }).status
  if (typeof status === "number" && status !== 409) return null
  const body = (error as { body?: unknown }).body
  if (body && typeof body === "object") {
    const { code, patients } = body as { code?: unknown; patients?: unknown }
    const kind = typeof code === "string" ? PACKET_CODES[code] : undefined
    if (kind && Array.isArray(patients) && patients.length > 0) {
      const named = patients.filter(
        (p): p is NamedPatient => !!p && typeof p === "object" && "patient_id" in p
      )
      if (named.length) return { kind, patientIds: named.map((p) => String(p.patient_id)), names: namesOf(named) }
    }
  }
  return parsePacketBlock(error.message)
}

/**
 * Reads the backend's German 409 detail (app/invoice_issuance.py). It names
 * patient ids, never names; the staff app resolves them to names.
 *
 * - "Leistungspaket: Startmonat fehlt … Patienten-IDs: pat_a, pat_b. Bitte …"
 * - "Leistungspaket für 1 Patient (Patienten-ID pat_a), 11/2026: Die SGB-XI-Rechnung ist bereits ausgestellt …"
 */
export function parsePacketBlock(message: string | null | undefined): PacketBlock | null {
  if (!message || !message.startsWith("Leistungspaket")) return null
  const many = /Patienten-IDs:\s*([^.]+)\./.exec(message)
  if (many) {
    const patientIds = many[1].split(",").map((id) => id.trim()).filter(Boolean)
    if (patientIds.length) return { kind: "start_missing", patientIds }
  }
  const one = /Patienten-ID\s+([^),\s]+)\)/.exec(message)
  if (one) return { kind: "issued_without_packet", patientIds: [one[1]] }
  return null
}

// -- "Patient öffnen" ------------------------------------------------------------

/** Query parameters of a link that opens a patient's form on /patients. */
export const PATIENT_PARAM = "patient"
export const FIELD_PARAM = "feld"
export const PACKET_FIELD = "leistungspaket"
/** The blocked Abrechnungsmonat (`MMYYYY`), the start month default in the form. */
export const MONTH_PARAM = "monat"

/**
 * Link to a patient's form, focused on the Leistungspaket month. `month` is
 * the month being billed; the form proposes it as the start month, so saving
 * the default charges the month that was blocked.
 */
export function patientPacketHref(patientId: string | number, month?: string): string {
  const params = new URLSearchParams({ [PATIENT_PARAM]: String(patientId), [FIELD_PARAM]: PACKET_FIELD })
  if (month) params.set(MONTH_PARAM, month)
  return `/patients?${params.toString()}`
}

/** The link's `monat=` as a start month default: a valid month, not in the future; else null. */
export function linkedStartMonth(param: string | null | undefined, now: Date = new Date()): string | null {
  if (!isBillingMonth(param)) return null
  return compareBillingMonths(param, currentBillingMonth(now)) <= 0 ? param : null
}

// -- Geburtsdatum in the form (P2) -------------------------------------------------

/**
 * Stored birthdate → value of an `<input type="date">` (`YYYY-MM-DD`).
 * The import stores German dates (`TT.MM.JJJJ`, sometimes `TT.MM.JJ`); the
 * old form stored ISO. Unknown formats give "" (the field stays empty).
 */
export function birthdateToInput(value: string | null | undefined, now: Date = new Date()): string {
  if (!value) return ""
  const trimmed = value.trim()
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed
  const german = /^(\d{1,2})\.(\d{1,2})\.(\d{2}|\d{4})$/.exec(trimmed)
  if (!german) return ""
  let year = Number(german[3])
  if (german[3].length === 2) {
    // A birthdate is never in the future: "45" is 1945, "05" is 2005 until 2105.
    const century = Math.floor(now.getFullYear() / 100) * 100
    year = century + year > now.getFullYear() ? century - 100 + year : century + year
  }
  const day = german[1].padStart(2, "0")
  const month = german[2].padStart(2, "0")
  return `${year}-${month}-${day}`
}

/**
 * The birthdate a save sends: unchanged dates go back as stored, a changed one in the import's format.
 * Since backend PR #11 only a valid date clears "Angaben prüfen", so an unreadable stored date sent
 * back unchanged keeps the flag (review pr6 #6); the form says so under the field.
 */
export function birthdateToSave(
  input: string,
  patient: { birthdate?: string | null } | null | undefined,
  now: Date = new Date()
): string {
  const stored = patient?.birthdate ?? ""
  return input === birthdateToInput(stored, now) ? stored : birthdateFromInput(input)
}

/** A flagged patient's stored birthdate that the form cannot show (pr6 #6), else null. */
export function unreadableBirthdate(
  patient: { birthdate?: string | null; needs_review?: boolean } | null | undefined,
  now: Date = new Date()
): string | null {
  const stored = patient?.birthdate?.trim() ?? ""
  return patient?.needs_review && stored && birthdateToInput(stored, now) === "" ? stored : null
}

/** `YYYY-MM-DD` from the date input → `TT.MM.JJJJ`, the format the import stores. */
export function birthdateFromInput(value: string): string {
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim())
  if (!iso) return value.trim()
  return `${iso[3]}.${iso[2]}.${iso[1]}`
}

/**
 * Start months the select offers for a patient. While the packet is on with a
 * known start month, the start can only move earlier (or stay).
 */
export function startOptionsFor(patient: PacketState | null | undefined, now: Date = new Date()): string[] {
  if (patient?.include_service_packet && !patient.service_packet_start_needed && patient.service_packet_since) {
    return monthsDownFrom(patient.service_packet_since)
  }
  return startMonthOptions(now)
}

/** Birthdate for display: `TT.MM.JJJJ` (glossary §7), else the stored text. */
export function formatBirthdate(value: string | null | undefined, now: Date = new Date()): string {
  if (!value) return "–"
  const iso = birthdateToInput(value, now)
  return iso ? birthdateFromInput(iso) : value
}

/** Leistungspaket state of a patient for lists and the detail view. */
export type PacketDisplay =
  | { kind: "off" }
  | { kind: "since"; month: string }
  | { kind: "start_missing" }
  | { kind: "stop_missing" }

export function packetDisplay(patient: PacketState): PacketDisplay {
  if (patient.service_packet_start_needed) {
    return patient.include_service_packet ? { kind: "start_missing" } : { kind: "stop_missing" }
  }
  if (patient.include_service_packet && patient.service_packet_since) {
    return { kind: "since", month: patient.service_packet_since }
  }
  return { kind: "off" }
}
