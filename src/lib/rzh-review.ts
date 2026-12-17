// RZH-Abgleich in plain German (audit R1, R4, R5, R8): who pays what, the
// patient picker instead of a typed Care-Event-ID, German texts for the
// backend's English refusals. Pure; covered by rzh-review.test.ts (`npm test`).

import type { BillingDetail, Patient, ReconciliationItem } from "./api"

const euroFormat = new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR" })
const longMonth = new Intl.DateTimeFormat("de-DE", { month: "long", year: "numeric" })

/** Absetzungen come as negative cents; staff see the positive amount with the label "Absetzung". */
export function absetzungEuro(cents: number): string {
  return euroFormat.format(Math.abs(cents) / 100)
}

/**
 * Names from the RZH PDF come in capitals ("UNBEKANNT, ROSWITHA"); shown in
 * normal casing (R8). Names that already have lower case stay as they are.
 */
export function displayName(name: string | null | undefined): string {
  const trimmed = (name ?? "").trim()
  if (!trimmed) return ""
  if (trimmed !== trimmed.toUpperCase()) return trimmed
  return trimmed.toLocaleLowerCase("de-DE").replace(/(^|[\s,\-'])(\p{L})/gu, (_, sep: string, ch: string) => sep + ch.toLocaleUpperCase("de-DE"))
}

/** The item's patient: the matched profile name, else the name printed by RZH. */
export function itemPatientName(item: Pick<ReconciliationItem, "patient_name" | "patient_name_raw">): string {
  return displayName(item.patient_name) || displayName(item.patient_name_raw) || "Unbekannter Patient"
}

function monthOfGermanDate(date: string | null | undefined): { month: number; year: number } | null {
  const match = date ? /^(\d{1,2})\.(\d{1,2})\.(\d{2}|\d{4})$/.exec(date.trim()) : null
  if (!match) return null
  const year = match[3].length === 2 ? 2000 + Number(match[3]) : Number(match[3])
  const month = Number(match[2])
  return month >= 1 && month <= 12 ? { month, year } : null
}

/** "August 2026" from the Leistungszeitraum ("01.08.26"), or null. */
export function serviceMonthLabel(start: string | null | undefined, end?: string | null): string | null {
  const parsed = monthOfGermanDate(start) ?? monthOfGermanDate(end)
  return parsed ? longMonth.format(new Date(parsed.year, parsed.month - 1, 1)) : null
}

/** R5: the confirm dialog says who pays how much, and why. */
export function confirmTexts(item: ReconciliationItem): { title: string; body: string } {
  const name = itemPatientName(item)
  const amount = absetzungEuro(item.amount_cents)
  const month = serviceMonthLabel(item.service_period_start, item.service_period_end)
  return {
    title: `${name} zahlt ${amount} selbst?`,
    body:
      `Die Kasse hat diesen Betrag${month ? ` für ${month}` : ""} abgesetzt. ` +
      "Danach können Sie dafür eine Privatrechnung ausstellen. Das Entlastungskonto ändert sich dadurch nicht.",
  }
}

/** The dismiss dialog names the patient and the amount too. */
export function dismissTexts(item: ReconciliationItem): { title: string; body: string } {
  return {
    title: `Absetzung von ${absetzungEuro(item.amount_cents)} für ${itemPatientName(item)} ohne Rechnung abschließen?`,
    body:
      "Der Patient erhält dafür keine Rechnung, und es werden keine Beträge geändert. " +
      "Die Absetzung bleibt mit Ihrem Grund in der Historie sichtbar.",
  }
}

/** "Rechnung ausstellen" for a confirmed Privatanteil (R7). */
export function issueEntlastungTexts(name: string | null | undefined, euros: number): { title: string; body: string } {
  return {
    title: `Rechnung über ${euroFormat.format(euros)} für ${displayName(name) || "diesen Patienten"} ausstellen?`,
    body: "Die Rechnung erhält eine feste Rechnungsnummer. Das lässt sich nicht rückgängig machen.",
  }
}

// ---------- patient picker (R4) ----------

function normalizeInsurance(value: string | null | undefined): string {
  return (value ?? "").replace(/\s+/g, "").toUpperCase()
}

/** The patient whose Versicherungsnummer RZH printed; the backend only accepts that patient. */
export function patientForInsurance<P extends Pick<Patient, "insurance_number">>(
  patients: P[],
  insurance: string | null | undefined
): P | null {
  const wanted = normalizeInsurance(insurance)
  if (!wanted) return null
  return patients.find((p) => normalizeInsurance(p.insurance_number) === wanted) ?? null
}

export interface EntlastungChoice {
  careEventId: string
  period: { start: string | null; end: string | null }
  invoicingMonth: string
  sumTotal: number
  /** One of the backend's suggestions (`candidate_care_event_ids`). */
  suggested: boolean
}

function periodKey(date: string | null | undefined): string {
  const match = date ? /^(\d{1,2})\.(\d{1,2})\.(\d{2}|\d{4})$/.exec(date.trim()) : null
  if (!match) return ""
  const year = match[3].length === 2 ? `20${match[3]}` : match[3]
  return `${year}${match[2].padStart(2, "0")}${match[1].padStart(2, "0")}`
}

/**
 * A patient's Entlastungsleistungen (Pflegekonto 4064) to assign an Absetzung
 * to: suggestions first, then the newest Leistungszeitraum first.
 */
export function entlastungChoices(
  details: Pick<BillingDetail, "care_event_id" | "event_type" | "care_account" | "period_start_date" | "period_end_date" | "invoicing_month" | "sum_total">[],
  suggestions: string[] | null | undefined
): EntlastungChoice[] {
  const suggested = new Set(suggestions ?? [])
  const seen = new Set<string>()
  const choices: EntlastungChoice[] = []
  for (const detail of details) {
    if (detail.event_type !== "Entleistung" || String(detail.care_account) !== "4064") continue
    if (seen.has(detail.care_event_id)) continue
    seen.add(detail.care_event_id)
    choices.push({
      careEventId: detail.care_event_id,
      period: { start: detail.period_start_date || null, end: detail.period_end_date || null },
      invoicingMonth: detail.invoicing_month,
      sumTotal: detail.sum_total,
      suggested: suggested.has(detail.care_event_id),
    })
  }
  return choices.sort((a, b) => {
    if (a.suggested !== b.suggested) return a.suggested ? -1 : 1
    return periodKey(b.period.start).localeCompare(periodKey(a.period.start))
  })
}

// ---------- backend refusals in German ----------

const REFUSALS: [RegExp, string][] = [
  [/different patient/i, "Diese Leistung gehört zu einem anderen Patienten. Die Versicherungsnummer muss mit der RZH-Abrechnung übereinstimmen."],
  [/not an Entlastungsleistung/i, "Das ist keine Entlastungsleistung (Pflegekonto 4064). Bitte wählen Sie eine andere Leistung."],
  [/cannot be rematched|already been finalized/i, "Diese Absetzung ist bereits abgeschlossen und kann nicht mehr geändert werden."],
  [/matched care event is required/i, "Bitte ordnen Sie die Absetzung zuerst einer Leistung zu."],
  [/no longer exists/i, "Die zugeordnete Leistung gibt es nicht mehr. Bitte ordnen Sie die Absetzung neu zu."],
  [/Issued invoice requires/i, "Für diese Leistung ist bereits eine Rechnung ausgestellt. Das muss als Korrektur geklärt werden; wenden Sie sich an die Systembetreuung."],
  [/different settlement item/i, "Für diese Leistung wurde bereits eine andere Absetzung bestätigt."],
  [/inconsistent with the service total|cannot confirm a private/i, "Der Betrag passt nicht zu dieser Leistung. Bitte prüfen Sie die Zuordnung."],
  [/not found/i, "Die Absetzung wurde nicht gefunden. Bitte laden Sie die Seite neu."],
]

const GENERIC =
  "Das hat nicht geklappt. Bitte versuchen Sie es erneut. Wenn es wieder passiert, wenden Sie sich an die Systembetreuung."

/** Backend errors on this page are English; staff get German (glossary §8), never the raw text. */
export function rzhErrorText(error: unknown): string {
  // ApiError keeps the backend's own (English) text in `detail`; `message` is already German.
  const detail = error instanceof Error ? (error as { detail?: unknown }).detail : null
  const message = typeof detail === "string" ? detail : error instanceof Error ? error.message : ""
  for (const [pattern, text] of REFUSALS) if (pattern.test(message)) return text
  return GENERIC
}
