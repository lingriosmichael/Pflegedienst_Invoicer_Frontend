// German money input (V11): staff type "1.497,00", "1497,5" or "1497"; the field
// shows "1.497,00 €" when it is not being edited. Pure; covered by
// money-input.test.ts (`npm test`).

const display = new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR" })
const editing = new Intl.NumberFormat("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })

/** `1.497,00 €`, the format used everywhere else in the app. */
export function formatMoneyDisplay(value: number): string {
  return display.format(value)
}

/** `1.497,00`: what the field holds while staff edit it. */
export function formatMoneyEditing(value: number): string {
  return editing.format(value)
}

/**
 * Parses a German amount. Returns euros rounded to cents, or `null` when the
 * text is not an amount (empty, letters, a minus sign, more than two decimals).
 * A comma is the decimal separator and dots group thousands; without a comma a
 * single dot followed by one or two digits is read as decimals ("1497.5").
 */
export function parseGermanMoney(text: string): number | null {
  const compact = text.replace(/[\s\u00a0\u202f€]/g, "")
  if (compact === "") return null
  let normalised: string
  if (compact.includes(",")) {
    if (!/^\d{1,3}(\.\d{3})*(,\d{0,2})?$|^\d+(,\d{0,2})?$/.test(compact)) return null
    normalised = compact.replace(/\./g, "").replace(",", ".")
  } else if (/^\d{1,3}(\.\d{3})+$/.test(compact)) {
    normalised = compact.replace(/\./g, "")
  } else if (/^\d+(\.\d{1,2})?$/.test(compact)) {
    normalised = compact
  } else {
    return null
  }
  const value = Number(normalised.endsWith(".") ? normalised.slice(0, -1) : normalised)
  return Number.isFinite(value) ? Math.round(value * 100) / 100 : null
}
