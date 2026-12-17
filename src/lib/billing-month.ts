// Abrechnungsmonat helpers (`MMYYYY`, e.g. "112026"). Pure functions without
// imports so `node --test` can load them directly.

const MONTH_PATTERN = /^(0[1-9]|1[0-2])(\d{4})$/

export function isBillingMonth(value: string | null | undefined): value is string {
  return !!value && MONTH_PATTERN.test(value)
}

function toIndex(month: string): number {
  return Number(month.slice(2)) * 12 + Number(month.slice(0, 2)) - 1
}

function fromIndex(index: number): string {
  const year = Math.floor(index / 12)
  const month = (index % 12) + 1
  return `${String(month).padStart(2, "0")}${year}`
}

/** The calendar month of `now`. */
export function currentBillingMonth(now: Date = new Date()): string {
  return fromIndex(now.getFullYear() * 12 + now.getMonth())
}

/** Default Abrechnungsmonat: the previous calendar month (project_context §5.6). */
export function defaultBillingMonth(now: Date = new Date()): string {
  return shiftBillingMonth(currentBillingMonth(now), -1)
}

export function shiftBillingMonth(month: string, delta: number): string {
  return fromIndex(toIndex(month) + delta)
}

/** Negative when `a` is before `b`. */
export function compareBillingMonths(a: string, b: string): number {
  return toIndex(a) - toIndex(b)
}

/**
 * Months offered in the switcher: the last `count` months up to the current
 * calendar month, newest first. Future months are never offered.
 */
export function billingMonthOptions(now: Date = new Date(), count = 24): string[] {
  const current = currentBillingMonth(now)
  return Array.from({ length: count }, (_, i) => shiftBillingMonth(current, -i))
}

/**
 * The month to show for a `?monat=` value: the value itself if it is a valid
 * month that is not in the future, else the default month.
 */
export function resolveBillingMonth(param: string | null | undefined, now: Date = new Date()): string {
  if (isBillingMonth(param) && compareBillingMonths(param, currentBillingMonth(now)) <= 0) return param
  return defaultBillingMonth(now)
}

const longMonth = new Intl.DateTimeFormat("de-DE", { month: "long", year: "numeric" })

/** "November 2026" */
export function billingMonthLabel(month: string): string {
  return longMonth.format(new Date(Number(month.slice(2)), Number(month.slice(0, 2)) - 1, 1))
}

/**
 * Months offered on "Monat abschließen" (spec D4): the last `count` months up
 * to last month, newest first. The current month is never offered: its
 * Abrechnungsdatei does not exist yet.
 */
export function closingMonthOptions(now: Date = new Date(), count = 12): string[] {
  const last = defaultBillingMonth(now)
  return Array.from({ length: count }, (_, i) => shiftBillingMonth(last, -i))
}

/**
 * The month for "Monat abschließen" from `?monat=`: a valid month up to last
 * month (older deep links stay valid), else last month (spec BR-1).
 */
export function resolveClosingMonth(param: string | null | undefined, now: Date = new Date()): string {
  const last = defaultBillingMonth(now)
  if (isBillingMonth(param) && compareBillingMonths(param, last) <= 0) return param
  return last
}

export type ClosingStepAnchor = "import" | "rzh" | "korrigieren" | "ausstellen"

/** `/monatsabschluss?monat=112026#import`; without a valid month the page opens last month. */
export function closingHref(month: string | null | undefined, anchor?: ClosingStepAnchor): string {
  const query = isBillingMonth(month) ? `?monat=${month}` : ""
  return `/monatsabschluss${query}${anchor ? `#${anchor}` : ""}`
}

/**
 * M9 (QA 17 Dec 2026): the note when `?monat=` asked for a month the page
 * cannot show, so the page never switches month silently. Null when nothing
 * was asked for or the asked month is the one shown.
 * "Dezember 2026 ist noch nicht verfügbar. Angezeigt: November 2026."
 */
export function unavailableMonthNote(param: string | null | undefined, shown: string): string | null {
  if (param == null || param === "" || param === shown) return null
  const shownText = `Angezeigt: ${billingMonthLabel(shown)}.`
  if (MONTH_PATTERN.test(param)) return `${billingMonthLabel(param)} ist noch nicht verfügbar. ${shownText}`
  const quoted = param.length > 20 ? `${param.slice(0, 20)}…` : param
  return `„${quoted}“ ist kein Abrechnungsmonat. ${shownText}`
}
