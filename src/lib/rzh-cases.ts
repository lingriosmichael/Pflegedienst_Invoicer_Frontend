// Step 2 "RZH prüfen" as one case at a time (spec docs/specs/rzh-automatic.md
// §3, PR step 2). Turns a case of GET /reconciliation/cases into what the
// card says: the question, the facts, the suggested answer as the main button
// and the alternatives. Pure; covered by rzh-cases.test.ts (`npm test`).
//
// Michael, 17 Dec 2026: the app never confirms a Privatanteil by itself; the
// suggested answer is only pre-selected and staff always click it.

import type {
  ReconciliationAutoSettled,
  ReconciliationCase,
  ReconciliationCaseAction,
  ReconciliationCaseEntry,
  ReconciliationCases,
  ReconciliationCaseType,
  ReconciliationItem,
} from "./api"
import { displayName } from "./rzh-review.ts"

const euroFormat = new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR" })
const countFormat = new Intl.NumberFormat("de-DE")
const longMonth = new Intl.DateTimeFormat("de-DE", { month: "long", year: "numeric" })

/** Same as `plural` in month-issue.ts; repeated so this file stays importable by node --test. */
function plural(count: number, one: string, other: string): string {
  return `${countFormat.format(count)} ${count === 1 ? one : other}`
}

export function euroCents(cents: number): string {
  return euroFormat.format(Math.abs(cents) / 100)
}

/** "August 2026" from `MMYYYY`, or null. */
export function monthLabel(month: string | null | undefined): string | null {
  if (!month || !/^\d{6}$/.test(month)) return null
  const m = Number(month.slice(0, 2))
  if (m < 1 || m > 12) return null
  return longMonth.format(new Date(Number(month.slice(2)), m - 1, 1))
}

/** Keys are the backend's reason_code constants (app/rzh_reconciliation.py). */
export const RZH_REASON_LABELS: Record<string, string> = {
  ENTITLEMENT_EXHAUSTED: "Jahresbetrag ausgeschöpft",
  ENTITLEMENT_MONTHLY_MAX_EXCEEDED: "Monatslimit überschritten",
  NONPAYMENT_COLLECTION: "Nichtzahlung/Mahnung",
  LATE_PAYMENT_CREDIT: "Gutschrift",
  DIRECT_PAYMENT: "Direktzahlung",
  DUPLICATE_BILLING: "Doppelabrechnung",
  MISSING_AUTHORIZATION: "Genehmigung fehlt",
  MEMBERSHIP_NOT_ACTIVE: "Nicht versichert",
  OTHER_MANUAL_REVIEW: "Sonstiger Grund",
}

export function reasonLabel(code: string | null | undefined): string | null {
  if (!code) return null
  return RZH_REASON_LABELS[code] ?? "Sonstiger Grund"
}

/** Why a suggestion is shown but cannot be used yet (`enabled: false`). */
const DISABLED_REASONS: Record<string, string> = {
  reason_not_confirmable_yet:
    "Bei Direktzahlung kann die App den Privatanteil noch nicht bestätigen. Die Absetzung bleibt offen, bis die App sie dem Patienten in Rechnung stellen kann.",
}

export function disabledReasonText(code: string | null | undefined): string {
  return (code && DISABLED_REASONS[code]) || "Diese Antwort ist in der App noch nicht möglich."
}

// ---------- the cases of the step ----------

/** Two more kinds next to the backend's: what the automatic rules A2/A3 would close. */
export type StepCaseType = ReconciliationCaseType | "gutschrift_cancels" | "already_decided"

export interface StepCase extends Omit<ReconciliationCase, "case_type"> {
  case_type: StepCaseType
}

function leistungsmonatOf(date: string | null | undefined): string | null {
  const match = date ? /^(\d{1,2})\.(\d{1,2})\.(\d{2}|\d{4})$/.exec(date.trim()) : null
  if (!match) return null
  const year = match[3].length === 2 ? `20${match[3]}` : match[3]
  return `${match[2].padStart(2, "0")}${year}`
}

/**
 * The automatic rules A2 (Gutschrift cancels the Absetzung) and A3 (already
 * decided in another file) are only reported by the backend until its step 3
 * applies them; the item stays open. So staff close it here with one click:
 * a dismiss with the backend's reason. A4 ("would match now") is no case of its
 * own: the item is a case already.
 */
export function autoSettledCase(row: ReconciliationAutoSettled, item: ReconciliationItem | undefined): StepCase | null {
  if (!row.closes_case || row.applied || row.action !== "dismiss" || !item) return null
  const amount = item.amount_cents < 0 ? -item.amount_cents : 0
  return {
    reconciliation_item_id: row.reconciliation_item_id,
    case_type: row.rule === "A2" ? "gutschrift_cancels" : "already_decided",
    reason_code: item.reason_code,
    patient_id: item.patient_id,
    display_name: displayName(item.patient_name) || displayName(item.patient_name_raw) || null,
    leistungsmonat: leistungsmonatOf(item.service_period_start) ?? leistungsmonatOf(item.service_period_end),
    amount_cents: amount,
    match_status: item.match_status,
    matched_care_event_id: item.matched_care_event_id,
    file: { batch_id: item.last_observed_batch_id, display_name: null },
    facts: {
      reason_code: item.reason_code,
      reason_raw: item.reason_raw,
      rzh_amount_cents: item.amount_cents,
      service_period_start: item.service_period_start,
      service_period_end: item.service_period_end,
      original_invoice_number: item.original_invoice_number,
      patient_name_raw: item.patient_name_raw,
      insurance_number: item.insurance_number,
      name_check: "unknown",
      current_entlastung_method: true,
      billed_cents: null,
      paid_by_kasse_cents: null,
      billing_detail_id: null,
      billing_status: null,
      invoice_number: null,
      entlastung_balance_after_cents: null,
      entlastung_month_imported: null,
    },
    suggestion: { action: "dismiss", reason_text: row.reason_text || "Automatisch erkannt" },
    alternatives: [],
    created_at: item.created_at,
  }
}

/** Every case the step shows: the backend's cases, then the ones A2/A3 would close. */
export function stepCases(data: ReconciliationCases, items: ReconciliationItem[] | undefined): StepCase[] {
  const cases: StepCase[] = [...data.cases]
  const shown = new Set(cases.map((c) => c.reconciliation_item_id))
  const byId = new Map((items ?? []).map((item) => [item.reconciliation_item_id, item]))
  for (const row of data.auto_settled) {
    if (shown.has(row.reconciliation_item_id)) continue
    const auto = autoSettledCase(row, byId.get(row.reconciliation_item_id))
    if (auto) {
      cases.push(auto)
      shown.add(auto.reconciliation_item_id)
    }
  }
  return cases
}

/** Whether the A2/A3 rows need the item list to become cards. */
export function needsItemsForAutoCases(data: ReconciliationCases | undefined): boolean {
  return !!data?.auto_settled.some((row) => row.closes_case && !row.applied && row.action === "dismiss")
}

/**
 * "Abrechnungsdatei November 2026 ausgewertet · 12 Absetzungen · 9 entschieden · 3 offen"
 * (spec §3.1). No "automatisch erledigt" yet: nothing is settled automatically
 * until the backend's step 3.
 */
export function resultLine(data: ReconciliationCases, open: number): string {
  const month = monthLabel(data.monat) ?? data.monat
  const files = data.files.length
  if (files === 0) return `Für ${month} ist noch keine Abrechnungsdatei ausgewertet.`
  const evaluated = data.files.every((file) => file.parse_status === "parsed")
  const fileText = files === 1 ? `Abrechnungsdatei ${month}` : `${countFormat.format(files)} Abrechnungsdateien ${month}`
  const parts = [`${fileText} ${evaluated ? "ausgewertet" : "erfasst"}`, plural(data.counts.absetzungen, "Absetzung", "Absetzungen")]
  if (data.counts.decided > 0) parts.push(`${countFormat.format(data.counts.decided)} entschieden`)
  // M6: the same "offen" count as the step header, the Übersicht and the sidebar.
  if (open > 0) parts.push(`${countFormat.format(open)} offen`)
  return parts.join(" · ")
}

// ---------- one card ----------

export type CardActionKind =
  | "confirm"
  | "dismiss"
  | "wait"
  | "choose_patient"
  | "choose_entry"
  | "set_insurance_number"
  | "create_patient"

export interface CardAction {
  kind: CardActionKind
  label: string
  enabled: boolean
  /** German, shown next to a disabled button. */
  disabledReason?: string
  /** confirm: the entry to confirm (match it first when `requiresMatch`). */
  careEventId?: string
  requiresMatch?: boolean
  /** dismiss: the reason, prefilled and editable. */
  reasonText?: string
  /** set_insurance_number / create_patient */
  patientId?: string
  patientName?: string | null
  insuranceNumber?: string | null
  /** choose_patient: the patients to pick from (none: all patients). */
  patients?: PatientChoice[]
  /** choose_entry: the entries to pick from (none: the patient's Entlastungsleistungen). */
  entries?: ReconciliationCaseEntry[]
}

/** A patient in the pick list: assign (match) or, with `insuranceNumber`, write the RZH number first. */
export interface PatientChoice {
  patientId: string
  name: string
  /** set_insurance_number: the number RZH printed, to write onto this patient. */
  insuranceNumber?: string
  currentInsuranceNumber?: string | null
}

export interface CardFact {
  label: string
  value: string
}

export interface CardModel {
  /** The question (spec §3.2). Names patient, amount and Leistungsmonat. */
  title: string
  /** Patient as staff know them, for buttons and toasts. */
  name: string
  amount: string
  month: string | null
  /** Patient · Leistungsmonat · Absetzung · Datei, on every card. */
  meta: string[]
  facts: CardFact[]
  /** Small line under the facts ("Restguthaben Entlastung 2026 laut App"). */
  smallFact: string | null
  /** One or two sentences that the case needs, never an intro. */
  note: { text: string; tone: "neutral" | "warning" } | null
  primary: CardAction
  secondary: CardAction[]
}

function caseName(c: StepCase): string {
  return displayName(c.display_name) || displayName(c.facts.patient_name_raw) || "Unbekannter Patient"
}

/** "für August 2026" or "" */
function forMonth(month: string | null): string {
  return month ? ` für ${month}` : ""
}

function patientChoices(actions: ReconciliationCaseAction[]): PatientChoice[] {
  const choices: PatientChoice[] = []
  const seen = new Set<string>()
  for (const action of actions) {
    if (action.action === "choose_patient" && action.patient_id && !seen.has(action.patient_id)) {
      seen.add(action.patient_id)
      choices.push({ patientId: action.patient_id, name: displayName(action.display_name) || "Unbekannter Patient" })
    } else if (action.action === "set_insurance_number" && !seen.has(action.patient_id)) {
      seen.add(action.patient_id)
      choices.push({
        patientId: action.patient_id,
        name: displayName(action.display_name) || "Unbekannter Patient",
        insuranceNumber: action.insurance_number,
        currentInsuranceNumber: action.current_insurance_number,
      })
    }
  }
  return choices
}

function entryChoices(actions: ReconciliationCaseAction[]): ReconciliationCaseEntry[] {
  const entries: ReconciliationCaseEntry[] = []
  for (const action of actions) {
    if (action.action === "choose_entry" && action.care_event_id) {
      entries.push({
        care_event_id: action.care_event_id,
        patient_id: action.patient_id ?? null,
        period_start_date: action.period_start_date ?? null,
        period_end_date: action.period_end_date ?? null,
        leistungsmonat: action.leistungsmonat ?? null,
        source_invoice_number: action.source_invoice_number ?? null,
        billed_cents: action.billed_cents ?? null,
      })
    }
  }
  return entries
}

function toAction(action: ReconciliationCaseAction, c: StepCase, name: string): CardAction {
  switch (action.action) {
    case "confirm_private_amount": {
      const enabled = action.enabled !== false
      // Short label (review G9): the card title already asks the full question
      // ("Zahlt {name} {amount} für {month} selbst?").
      return {
        kind: "confirm",
        label: c.case_type === "name_differs" ? `Ja, das ist ${name}: zahlt selbst` : "Ja, zahlt selbst",
        enabled,
        disabledReason: enabled ? undefined : disabledReasonText(action.disabled_reason),
        careEventId: action.care_event_id,
        requiresMatch: action.requires_match,
      }
    }
    case "dismiss":
      return { kind: "dismiss", label: "Ohne Rechnung abschließen", enabled: action.enabled !== false, reasonText: action.reason_text }
    case "wait":
      return { kind: "wait", label: "Später erneut prüfen", enabled: action.enabled !== false }
    case "choose_patient":
      return { kind: "choose_patient", label: "Patienten wählen", enabled: action.enabled !== false }
    case "choose_entry":
      return { kind: "choose_entry", label: "Leistung wählen", enabled: action.enabled !== false }
    case "set_insurance_number": {
      const who = displayName(action.display_name) || "dem Patienten"
      return {
        kind: "set_insurance_number",
        label: action.current_insurance_number
          ? `Versicherungsnummer bei ${who} ändern und zuordnen`
          : `Versicherungsnummer bei ${who} eintragen und zuordnen`,
        enabled: action.enabled !== false,
        patientId: action.patient_id,
        patientName: displayName(action.display_name) || null,
        insuranceNumber: action.insurance_number,
      }
    }
    case "create_patient":
      return {
        kind: "create_patient",
        label: "Patient anlegen",
        enabled: action.enabled !== false,
        patientName: displayName(action.name) || null,
        insuranceNumber: action.insurance_number,
      }
  }
}

function titleFor(c: StepCase, primary: CardAction, name: string, amount: string, month: string | null): string {
  const rzhName = displayName(c.facts.patient_name_raw) || name
  switch (primary.kind) {
    case "confirm":
      return `Zahlt ${name} ${amount}${forMonth(month)} selbst?`
    case "dismiss":
      return `Absetzung über ${amount} für ${name}${month ? ` (${month})` : ""} ohne Rechnung abschließen?`
    case "choose_patient":
    case "set_insurance_number":
    case "create_patient":
      return `Welcher Patient ist ${rzhName}?`
    case "choose_entry":
      return `Zu welcher Leistung von ${name} gehört die Absetzung über ${amount}${forMonth(month)}?`
    case "wait":
      return `Die Leistung von ${name}${forMonth(month)} ist noch nicht gefunden`
  }
}

function noteFor(c: StepCase, primary: CardAction, name: string, month: string | null): CardModel["note"] {
  const invoice = c.facts.invoice_number != null && c.facts.invoice_number !== "" ? String(c.facts.invoice_number) : null
  switch (c.case_type) {
    case "reported_twice":
      return { text: "Dieselbe Absetzung steht auch in einer anderen Abrechnungsdatei dieses Monats.", tone: "neutral" }
    case "gutschrift_cancels":
      return { text: "Die Kasse hat diesen Betrag mit einer Gutschrift nachgezahlt.", tone: "neutral" }
    case "already_decided":
      return { text: "Dieselbe Absetzung wurde schon in einer früheren Abrechnungsdatei entschieden.", tone: "neutral" }
    case "already_invoiced":
      return {
        text: `${invoice ? `Rechnung ${invoice}` : "Eine Rechnung"} für diese Leistung ist bereits ausgestellt. Bitte informieren Sie Frau Jung.`,
        tone: "warning",
      }
    case "entry_already_confirmed":
      return { text: "Für diese Leistung ist der Privatanteil schon mit einer anderen Absetzung bestätigt.", tone: "neutral" }
    case "amount_mismatch":
      return { text: "Die Absetzung ist höher als der abgerechnete Betrag der zugeordneten Leistung.", tone: "warning" }
    case "patient_not_found":
      if (primary.kind === "wait") {
        return {
          text: `Die RZH-Datei nennt keine Versicherungsnummer. Die App ordnet die Absetzung zu, sobald die Leistung${c.facts.original_invoice_number ? ` mit der Rechnungsnummer ${c.facts.original_invoice_number}` : ""} importiert ist.`,
          tone: "neutral",
        }
      }
      return { text: "Kein Patient hat die Versicherungsnummer aus der RZH-Datei.", tone: "neutral" }
    case "several_profiles":
      return { text: "Mehrere Patienten haben die Versicherungsnummer aus der RZH-Datei.", tone: "warning" }
    case "entry_not_found":
      if (c.facts.entlastung_month_imported === false && month) {
        return {
          text: `Für ${month} ist keine Entlastungsleistung von ${name} importiert. Importieren Sie die Abrechnungsdatei für ${month}.`,
          tone: "neutral",
        }
      }
      return { text: `Für ${name} ist${forMonth(month)} keine passende Entlastungsleistung zu finden.`, tone: "neutral" }
    default:
      if (c.reason_code === "NONPAYMENT_COLLECTION") return { text: "Die Kasse kann noch nachzahlen.", tone: "neutral" }
      return null
  }
}

/** The card for one case. */
export function caseCard(c: StepCase): CardModel {
  const name = caseName(c)
  const amount = euroCents(c.amount_cents)
  const month = monthLabel(c.leistungsmonat)

  const suggestion = toAction(c.suggestion, c, name)
  const candidates = patientChoices([c.suggestion, ...c.alternatives])
  const entries = entryChoices(c.alternatives)
  // Hand the pick lists to the action that opens them.
  const primary: CardAction = {
    ...suggestion,
    ...(suggestion.kind === "choose_patient" ? { patients: candidates } : {}),
    ...(suggestion.kind === "choose_entry" ? { entries } : {}),
  }

  const secondary: CardAction[] = []
  const has = (kind: CardActionKind) => primary.kind === kind || secondary.some((a) => a.kind === kind)
  for (const alternative of c.alternatives) {
    const action = toAction(alternative, c, name)
    if (action.kind === "choose_patient" || action.kind === "set_insurance_number") {
      if (primary.kind === "choose_patient" || has("choose_patient")) continue
      const others = candidates.filter((p) => p.patientId !== (primary.patientId ?? c.patient_id))
      // One namesake without the number is the main button already; others go into the list.
      if (action.kind === "set_insurance_number" && primary.kind === "set_insurance_number" && others.length === 0) continue
      secondary.push({ kind: "choose_patient", label: "Anderen Patienten wählen", enabled: true, patients: others })
    } else if (action.kind === "choose_entry") {
      if (has("choose_entry")) continue
      secondary.push({ kind: "choose_entry", label: "Andere Leistung wählen", enabled: true, entries })
    } else if (action.kind === "dismiss" && primary.kind === "confirm" && !primary.enabled) {
      // The patient is billed (Direktzahlung, Michael 17 Dec 2026): while the app
      // cannot confirm yet, closing without an invoice would lose it for good.
      continue
    } else if (!has(action.kind)) {
      secondary.push(action)
    }
  }

  const facts: CardFact[] = []
  if (c.facts.billed_cents != null) facts.push({ label: "Abgerechnet", value: euroCents(c.facts.billed_cents) })
  if (c.facts.paid_by_kasse_cents != null) facts.push({ label: "Von der Kasse bezahlt", value: euroCents(c.facts.paid_by_kasse_cents) })
  const reason = reasonLabel(c.reason_code ?? c.facts.reason_code)
  if (reason) facts.push({ label: "Grund laut RZH", value: reason })
  if (c.case_type === "name_differs" && c.facts.patient_name_raw) {
    facts.push({ label: "Name in der RZH-Datei", value: displayName(c.facts.patient_name_raw) })
  }
  // Only the 2026 reference exists (backend); hidden for other years.
  const balance = c.facts.entlastung_balance_after_cents
  const smallFact =
    balance != null && c.leistungsmonat?.endsWith("2026")
      ? `Restguthaben Entlastung 2026 laut App: ${euroFormat.format(balance / 100)}`
      : null

  return {
    title: titleFor(c, primary, name, amount, month),
    meta: [
      name,
      ...(month ? [`Leistungsmonat ${month}`] : []),
      `Absetzung ${amount}`,
      ...(c.file.display_name ? [`Datei ${c.file.display_name}`] : []),
    ],
    name,
    amount,
    month,
    facts,
    smallFact,
    note: noteFor(c, primary, name, month),
    primary,
    secondary,
  }
}

/** Toast after an answer: names patient, amount and Leistungsmonat. */
export function doneText(card: Pick<CardModel, "name" | "amount" | "month">, kind: "confirm" | "dismiss" | "match"): string {
  const what = `${card.amount}${forMonth(card.month)}`
  if (kind === "confirm") return `Bestätigt: ${card.name} zahlt ${what} selbst.`
  if (kind === "dismiss") return `Absetzung über ${card.amount} für ${card.name}${card.month ? ` (${card.month})` : ""} ohne Rechnung abgeschlossen.`
  return `Absetzung über ${what} für ${card.name} zugeordnet. Es wurden keine Beträge geändert.`
}

/**
 * A patient picked in "Patienten wählen". An unmatched case can write the RZH
 * Versicherungsnummer onto the picked patient (the case then matches by it).
 * A matched case (name_differs) already belongs to the patient with that
 * number: it is only re-matched (POST /match), which the backend allows only
 * for a patient with the same number. Writing the number onto a second patient
 * would leave the case where it was and give two patients one number.
 */
export type PickPath = "set_number" | "match" | "wrong_number"

export function patientPickPath({
  matched,
  rzhNumber,
  fromChoices,
  pickedNumber,
}: {
  /** The case's item is matched already (`match_status === "matched"`). */
  matched: boolean
  /** The Versicherungsnummer in the RZH file; empty for a text row. */
  rzhNumber: string | null | undefined
  /** Picked from the backend's choices: whether it offers writing the number. */
  fromChoices: { setsNumber: boolean } | null
  /** Picked from all patients: their own number ("" for none). */
  pickedNumber: string | null | undefined
}): PickPath {
  const rzh = normalizeInsuranceNumber(rzhNumber)
  if (fromChoices) return fromChoices.setsNumber ? (matched ? "wrong_number" : "set_number") : "match"
  if (!rzh) return "match"
  const own = normalizeInsuranceNumber(pickedNumber)
  if (own === rzh) return "match"
  if (own === "" && !matched) return "set_number"
  return "wrong_number"
}

export function normalizeInsuranceNumber(value: string | null | undefined): string {
  return (value ?? "").replace(/\s+/g, "").toUpperCase()
}

/** Enter answers with the suggestion; a held key (auto-repeat) never does, or it would answer the next case too. */
export function answersOnEnter(event: { key: string; repeat: boolean }): boolean {
  return event.key === "Enter" && !event.repeat
}

/** "Absetzung 2 von 3": the card at `cursor`, wrapping when cases were decided meanwhile. */
export function currentIndex(cursor: number, total: number): number {
  if (total <= 0) return 0
  return ((cursor % total) + total) % total
}

// ---------- RZH-Abgleich page (R3) ----------

/** `Name_<uuid>.pdf` (the stored upload) without the uuid, like the backend's `display_name` fallback. */
export function storedFileDisplayName(fileName: string | null | undefined): string {
  const name = (fileName ?? "").trim()
  const match = /^(.+)_[0-9a-f]{32}(\.pdf)$/i.exec(name)
  return match ? `${match[1]}${match[2]}` : name
}

/** The name staff gave the file (backend PR 15), else the stored name without the uuid. */
export function batchFileName(batch: { display_name?: string | null; source_file_name: string }): string {
  return batch.display_name?.trim() || storedFileDisplayName(batch.source_file_name)
}
