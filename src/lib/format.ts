// Display formats from glossary-de.md §7. Display only: never feed these
// strings back into API calls or comparisons.

const euroFormat = new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR" })

/** `1.234,56 €` */
export function formatEuro(value: number): string {
  return euroFormat.format(value)
}

/**
 * `TT.MM.JJJJ`, always with a 4-digit year. The backend sends German dates
 * with 2-digit years ("01.11.26") for service periods and ISO strings for
 * timestamps; both are normalised here.
 */
export function formatDate(value: string | null | undefined, empty = "–"): string {
  if (!value) return empty
  const short = /^(\d{2})\.(\d{2})\.(\d{2})$/.exec(value)
  if (short) return `${short[1]}.${short[2]}.20${short[3]}`
  if (/^\d{2}\.\d{2}\.\d{4}$/.test(value)) return value
  // A date without a time ("2026-05-01") is a calendar day: no time-zone shift.
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (iso) return `${iso[3]}.${iso[2]}.${iso[1]}`
  const parsed = new Date(value)
  if (Number.isNaN(parsed.getTime())) return value
  return parsed.toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric" })
}

/** `01.11.2026 – 30.11.2026` */
export function formatPeriod(start: string | null | undefined, end: string | null | undefined, empty = "–"): string {
  if (!start && !end) return empty
  return `${formatDate(start, empty)} – ${formatDate(end, empty)}`
}

const longMonth = new Intl.DateTimeFormat("de-DE", { month: "long", year: "numeric" })

/**
 * Abrechnungs- or Leistungsmonat from the API (`MMYYYY`, e.g. "112026"):
 * `11/2026` in tables, `November 2026` in running text. Anything that is not
 * a valid `MMYYYY` is shown unchanged.
 */
export function formatBillingMonth(value: string | null | undefined, style: "short" | "long" = "short", empty = "–"): string {
  if (!value) return empty
  const match = /^(\d{2})(\d{4})$/.exec(value)
  if (!match) return value
  const month = Number(match[1])
  if (month < 1 || month > 12) return value
  if (style === "short") return `${match[1]}/${match[2]}`
  return longMonth.format(new Date(Number(match[2]), month - 1, 1))
}

// Care account / service type (`event_type`), glossary-de.md §4: never the
// code names "SGBXI" or "Entleistung" on screen. NBSP in "SGB XI".
const EVENT_TYPE_LABELS: Record<string, string> = {
  SGBXI: "SGB XI",
  SGBV: "SGB V",
  Entleistung: "Entlastungsleistung",
  Verhinderungspflege: "Verhinderungspflege",
  ServicePacket: "Leistungspaket",
}

export function eventTypeLabel(eventType: string | null | undefined): string {
  if (!eventType) return "–"
  return EVENT_TYPE_LABELS[eventType] ?? eventType
}
