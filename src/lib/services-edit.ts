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

const round2 = (value: number) => Math.round(value * 100) / 100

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
