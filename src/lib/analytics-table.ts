// Auswertungen (audit W3): the numbers behind a chart as a table and as a CSV
// file for Excel. Pure; covered by analytics-table.test.ts (`npm test`).
// Aggregates only (sums and counts per month): no patient data.

export interface MonthColumn {
  key: string
  label: string
  kind: "euro" | "count"
}

const euroFormat = new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR" })
const countFormat = new Intl.NumberFormat("de-DE")
const axisEuro = new Intl.NumberFormat("de-DE", { maximumFractionDigits: 0 })
const csvNumber = new Intl.NumberFormat("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: false })

/** Axis label: "10.000 €" (glossary §7, never "10000"). */
export function euroTick(value: number): string {
  return `${axisEuro.format(value)}\u00a0€`
}

/** Axis label for counts: "1.204". */
export function countTick(value: number): string {
  return countFormat.format(value)
}

export function formatCell(value: unknown, kind: MonthColumn["kind"]): string {
  const n = Number(value) || 0
  return kind === "euro" ? euroFormat.format(n) : countFormat.format(n)
}

/** Column totals for the table footer. */
/** A row's value by column key (rows are plain objects from the API). */
export function cellValue(row: object, key: string): unknown {
  return (row as Record<string, unknown>)[key]
}

export function columnTotals(rows: object[], columns: MonthColumn[]): Record<string, number> {
  const totals: Record<string, number> = {}
  for (const column of columns) {
    const sum = rows.reduce((acc: number, row) => acc + (Number(cellValue(row, column.key)) || 0), 0)
    totals[column.key] = column.kind === "euro" ? Math.round(sum * 100) / 100 : sum
  }
  return totals
}

function csvField(text: string): string {
  return /[;"\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

/**
 * CSV for a German Excel: semicolons, decimal comma, no thousands separator,
 * UTF-8 with BOM so umlauts open correctly. First column "Monat" (`11/2026`).
 */
export function monthCsv(rows: { month: string }[], columns: MonthColumn[]): string {
  const header = ["Monat", ...columns.map((c) => (c.kind === "euro" ? `${c.label} (EUR)` : c.label))]
  const lines = rows.map((row) => [
    row.month,
    ...columns.map((c) => {
      const n = Number(cellValue(row, c.key)) || 0
      return c.kind === "euro" ? csvNumber.format(n) : String(n)
    }),
  ])
  return "\ufeff" + [header, ...lines].map((line) => line.map(csvField).join(";")).join("\r\n") + "\r\n"
}

/** "Auswertung_SGB-V_2026.csv": ASCII only. */
export function csvFileName(topic: string, year: string | null): string {
  const safe = topic
    .replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss")
    .replace(/Ä/g, "Ae").replace(/Ö/g, "Oe").replace(/Ü/g, "Ue")
    .replace(/[^A-Za-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
  return `Auswertung_${safe}${year ? `_${year}` : ""}.csv`
}
