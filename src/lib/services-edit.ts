// "Leistungen bearbeiten" (spec step 3): the preview of the amounts while
// staff edit lines. Mirrors the backend's update_services (SGB XI adds 6 %
// Investitionskosten; Entlastungsleistung stays fully covered until RZH); the
// saved amounts always come back from the backend. Pure; covered by
// services-edit.test.ts (`npm test`).

export interface EditableLine {
  quantity_value: number
  unit_price: number
  line_total: number
}

/**
 * Cents, half-up, like the backend: it rounds `Decimal(str(x))` with ROUND_HALF_UP. Python's `str` and JS
 * `String` both print the shortest form of a float, so rounding that text gives the backend's cent (0,5 × 2,01 →
 * 1,01; 3 × 1,115 → 3,34), where `Math.round(x * 100)` is off by one on some halves (fe9 #5).
 */
export function round2(value: number): number {
  if (!Number.isFinite(value)) return value
  const text = String(Math.abs(value))
  if (text.includes("e")) return Math.round(value * 100) / 100
  const [whole, fraction = ""] = text.split(".")
  let cents = Number(whole) * 100 + Number((fraction + "00").slice(0, 2))
  if ((fraction[2] ?? "0") >= "5") cents += 1
  return (value < 0 ? -cents : cents) / 100
}

export function lineTotal(quantity: number, unitPrice: number): number {
  return round2(quantity * unitPrice)
}

export interface AmountPreview {
  /** Leistungssumme */
  serviceTotal: number
  /** Investitionskosten (6 %), SGB XI only */
  investment: number
  /** Privatanteil without the Leistungspaket */
  amountOwed: number
  /** Rechnungsbetrag: Privatanteil plus Leistungspaket */
  invoiceAmount: number
}

export function previewAmounts(input: {
  lines: EditableLine[]
  /** "Von der Kasse bezahlt", euros. */
  covered: number
  eventType: string
  /** Leistungspaket on this invoice, euros (0 when none). */
  packet: number
}): AmountPreview {
  const serviceTotal = round2(input.lines.reduce((sum, line) => sum + (line.line_total || 0), 0))
  const isSgbXI = input.eventType === "SGBXI"
  const investment = isSgbXI ? round2(serviceTotal * 0.06) : 0
  const amountOwed = input.eventType === "Entleistung" ? 0 : round2(Math.max(0, serviceTotal - input.covered + investment))
  return { serviceTotal, investment, amountOwed, invoiceAmount: round2(amountOwed + (input.packet || 0)) }
}

/** German message for the "Von der Kasse bezahlt" field, or null when it is fine. */
export function coveredProblem(covered: number | null, serviceTotal: number): string | null {
  if (covered === null) return "Bitte geben Sie einen Betrag wie 1.497,00 ein."
  if (covered > serviceTotal) return "Der Betrag der Kasse darf die Leistungssumme nicht übersteigen."
  return null
}

/** "1,5", "1.5" or "2" as typed into Menge; NaN for anything else (empty included). */
export function parseQuantity(raw: string): number {
  const text = raw.trim()
  return /^\d+([.,]\d+)?$/.test(text) ? Number(text.replace(",", ".")) : Number.NaN
}

/** A quantity as shown in the Menge field: German decimal comma, empty when not a number. */
export function formatQuantity(value: number): string {
  return Number.isFinite(value) ? String(value).replace(".", ",") : ""
}

/** A quantity staff may save: a finite number, not negative. */
export function isValidQuantity(value: number): boolean {
  return Number.isFinite(value) && value >= 0
}

/** One cache entry per invoice's lines, shared by the dialog and the lines panel in "Rechnungen". */
export function servicesQueryKey(billingDetailId: string): readonly ["billing-detail-services", string] {
  return ["billing-detail-services", billingDetailId]
}

/**
 * After a save: every open view of these lines loads them again, so an open panel never writes its
 * older copy back over the change (review N1, lost update).
 */
export function refreshSavedLines(
  client: { invalidateQueries: (filters: { queryKey: readonly unknown[] }) => unknown },
  billingDetailId: string
): void {
  void client.invalidateQueries({ queryKey: servicesQueryKey(billingDetailId) })
}
