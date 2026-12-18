// The four steps of a billing month (billing-month-flow.md §3) derived from
// GET /dashboard/summary. Pure and side-effect free; covered by
// month-steps.test.ts (`npm test`) for states A–H.
//
// Rules: dashboard.md §3.3, with Michael's decisions from project_context §5.6:
// step 1 needs SGB XI and Entlastungsleistung; step 2 is a hint, not a gate
// (the dashboard still points at it first); unfinished older months get a row.

import type { DashboardSummary, ImportMode } from "./api"
import {
  billingMonthLabel,
  closingHref,
  compareBillingMonths,
  shiftBillingMonth,
  type ClosingStepAnchor,
} from "./billing-month.ts"
import { importedOnEveryFile, monthFailedOpen, monthFiles, samePeriodConflictCount } from "./month-files.ts"

export type StepKey = "import" | "rzh" | "corrections" | "issue"
export type StepState = "open" | "in_progress" | "needs_attention" | "done" | "unavailable"
/** Dot colour of a "Zu erledigen" row. */
export type RowTone = "next" | "warning" | "danger" | "neutral" | "done" | "success"

export interface DetailPart {
  text: string
  tone?: "warning"
}

export interface MonthStep {
  key: StepKey
  number: 1 | 2 | 3 | 4
  name: string
  state: StepState
  /** Row title: what is the case, with the count. */
  title: string
  /** Counts and blockers after "Schritt n · Name". */
  details: DetailPart[]
  href: string
  linkLabel: string
  isNext: boolean
}

export interface NextAction {
  step: StepKey
  /** Label of the dashboard's one primary button. */
  label: string
  /** "Monat abschließen" at the first step that is not done. */
  href: string
}

export interface TodoRow {
  key: string
  tone: RowTone
  title: string
  details: DetailPart[]
  href?: string
  linkLabel?: string
  /** Set for the four step rows. */
  step?: MonthStep
}

export interface MonthOverview {
  steps: MonthStep[]
  next: NextAction | null
  allDone: boolean
  rows: TodoRow[]
}

// ---------- formatting (de-DE, glossary-de.md §7) ----------

const countFormat = new Intl.NumberFormat("de-DE")
const euroFormat = new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR" })
const dateFormat = new Intl.DateTimeFormat("de-DE", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  timeZone: "Europe/Berlin",
})
const listFormat = new Intl.ListFormat("de", { type: "conjunction" })

function n(value: number): string {
  return countFormat.format(value)
}

function count(value: number, one: string, other: string): string {
  return `${n(value)} ${value === 1 ? one : other}`
}

function date(iso: string | null | undefined): string | null {
  if (!iso) return null
  const parsed = new Date(iso)
  return Number.isNaN(parsed.getTime()) ? null : dateFormat.format(parsed)
}

export function euroFromCents(cents: number): string {
  return euroFormat.format(cents / 100)
}

const MODE_LABELS: Record<ImportMode, string> = {
  sgbxi: "SGB\u00a0XI",
  sgbv: "SGB\u00a0V",
  verhinderungspflege: "Verhinderungspflege",
  entleistung: "Entlastungsleistung",
}
const MODE_ORDER: ImportMode[] = ["sgbxi", "sgbv", "verhinderungspflege", "entleistung"]
/** Required for "Import erledigt" (project_context §5.6). */
export const REQUIRED_MODES: ImportMode[] = ["sgbxi", "entleistung"]

// ---------- links ----------

/** Anchor of each step on "Monat abschließen" (spec Feature 1, route). */
export const STEP_ANCHORS: Record<StepKey, ClosingStepAnchor> = {
  import: "import",
  rzh: "rzh",
  corrections: "korrigieren",
  issue: "ausstellen",
}

// Every link carries the month (spec "Changes to existing screens", U7).
// Steps 1, 3 and 4 live on /monatsabschluss; Absetzungen are decided in the
// RZH-Abgleich; invoices are listed under "Rechnungen" (spec Feature 2).
function links(summary: DashboardSummary) {
  const m = encodeURIComponent(summary.month)
  const importStep = closingHref(summary.month, "import")
  const corrections = closingHref(summary.month, "korrigieren")
  return {
    upload: importStep,
    process: importStep,
    rzhRegister: `/rzh-abgleich?monat=${m}#erfassen`,
    rzhReview: `/rzh-abgleich?monat=${m}#pruefen`,
    rzhReleased: `/rzh-abgleich?monat=${m}#freigegeben`,
    drafts: corrections,
    lateBlocks: corrections,
    issue: closingHref(summary.month, "ausstellen"),
    billing: `/rechnungen?monat=${m}`,
    // Michael, 17 Dec 2026: "noch nicht versendet" is about this month only; the row counts what this
    // link lists (see MonthOverviewOptions).
    billingUnsent: `/rechnungen?monat=${m}&status=ausgestellt`,
  }
}

const UNAVAILABLE_DETAIL: DetailPart[] = [{ text: "Nicht verfügbar" }]

// ---------- steps ----------

function importStep(summary: DashboardSummary, href: ReturnType<typeof links>): Omit<MonthStep, "isNext"> {
  const base = { key: "import" as const, number: 1 as const, name: "Import" }
  const imp = summary.import
  if (!imp) {
    return { ...base, state: "unavailable", title: "Stand des Imports nicht verfügbar", details: UNAVAILABLE_DETAIL, href: href.upload, linkLabel: "Öffnen" }
  }
  const month = billingMonthLabel(summary.month)
  if (!imp.last_import_at) {
    return {
      ...base,
      state: "open",
      title: `Abrechnungsdatei für ${month} importieren`,
      details: [{ text: "Noch keine Datei für diesen Monat" }],
      href: href.upload,
      linkLabel: "Importieren",
    }
  }

  // `imported`: the account ran on every file of the month (a further file runs it again).
  const modes = MODE_ORDER.map((mode) => ({ mode, ...imp.modes[mode], imported: importedOnEveryFile(summary, mode) }))
  const fileCount = monthFiles(summary).length
  // Uploaded and prepared, but no Pflegekonto run yet.
  if (!MODE_ORDER.some((mode) => imp.modes[mode]?.imported)) {
    const uploaded = date(imp.last_import_at)
    return {
      ...base,
      state: "in_progress",
      title: "Abrechnungsdatei hochgeladen, noch nicht importiert",
      details: uploaded ? [{ text: `Hochgeladen am ${uploaded}` }] : [],
      href: href.process,
      linkLabel: "Fortsetzen",
    }
  }
  const committed = modes.reduce((sum, m) => sum + (m.committed || 0), 0)
  const failed = modes.filter((m) => monthFailedOpen(m) > 0)
  const failedTotal = failed.reduce((sum, m) => sum + monthFailedOpen(m), 0)
  // Two files bill the same patient, account and period differently: held back until staff keep one.
  const conflicts = samePeriodConflictCount(summary)
  const conflictText = `${count(conflicts, "Eintrag steht", "Einträge stehen")} in beiden Dateien unterschiedlich`
  const missingRequired = modes.filter((m) => REQUIRED_MODES.includes(m.mode) && !m.imported)
  const missingOptional = modes.filter((m) => !REQUIRED_MODES.includes(m.mode) && !m.imported)
  const when = date(imp.last_import_at)
  const committedPart: DetailPart = { text: `${count(committed, "Eintrag", "Einträge")} übernommen${when ? ` am ${when}` : ""}` }
  const missingText = (list: typeof modes) =>
    `${listFormat.format(list.map((m) => MODE_LABELS[m.mode]))} noch nicht importiert`

  if (failedTotal > 0) {
    const details: DetailPart[] = [{ text: listFormat.format(failed.map((m) => MODE_LABELS[m.mode])) }]
    if (conflicts > 0) details.push({ text: conflictText, tone: "warning" })
    if (missingRequired.length) details.push({ text: missingText(missingRequired) })
    return {
      ...base,
      state: "needs_attention",
      title: `${count(failedTotal, "Eintrag", "Einträge")} nicht übernommen`,
      details,
      href: href.process,
      linkLabel: "Prüfen",
    }
  }
  if (conflicts > 0) {
    return {
      ...base,
      state: "needs_attention",
      title: conflictText,
      details: missingRequired.length ? [committedPart, { text: missingText(missingRequired) }] : [committedPart],
      href: href.process,
      linkLabel: "Prüfen",
    }
  }
  if (missingRequired.length) {
    // A further file of the month that has not run at all is named (two RZH batches).
    const unrun = fileCount > 1 ? monthFiles(summary).filter((file) => !MODE_ORDER.some((mode) => file.modes[mode]?.imported)) : []
    return {
      ...base,
      state: "in_progress",
      title: unrun.length === 1 ? `${unrun[0].displayName} noch nicht importiert` : missingText(missingRequired),
      details: [committedPart],
      href: href.process,
      linkLabel: "Fortsetzen",
    }
  }
  const details = [committedPart]
  if (missingOptional.length) details.push({ text: missingText(missingOptional) })
  const title = fileCount > 1 ? `${n(fileCount)} Abrechnungsdateien importiert` : "Abrechnungsdatei importiert"
  return { ...base, state: "done", title, details, href: href.process, linkLabel: "Ansehen" }
}

/** A file of the month whose RZH evaluation needs a look (`import.files[].rzh_parse_status`). */
export interface RzhFileProblem {
  importId: string
  /** Stored name, for POST /reconciliation/parse. */
  fileName: string
  displayName: string
  /** "failed": could not be evaluated; "incomplete": evaluated, some entries to check; "not_evaluated": registered or never registered. */
  status: "failed" | "incomplete" | "not_evaluated"
}

/**
 * Files of the month that are not fully evaluated as RZH evidence. Without
 * per-file statuses (a backend before PR 13), the month's file stands in when
 * the summary says a file needs review or none was evaluated.
 */
export function rzhFileProblems(summary: DashboardSummary): RzhFileProblem[] {
  const files = monthFiles(summary)
  if (summary.import?.files) {
    return files.flatMap((file): RzhFileProblem[] => {
      const status = file.rzhParseStatus
      if (status === "parsed") return []
      const kind = status === "failed" ? "failed" : status === "incomplete" ? "incomplete" : "not_evaluated"
      return [{ importId: file.importId, fileName: file.fileName, displayName: file.displayName, status: kind }]
    })
  }
  const month = summary.rzh?.month
  const file = files[0]
  if (!file || !month || (month.files_needing_review === 0 && month.statement_registered !== false)) return []
  return [{ importId: file.importId, fileName: file.fileName, displayName: file.displayName, status: "failed" }]
}

/** "Teil 2.pdf konnte nicht ausgewertet werden" */
export function rzhFileText(problem: RzhFileProblem): string {
  if (problem.status === "incomplete") return `${problem.displayName} ausgewertet, einige Einträge prüfen Sie im RZH-Abgleich`
  if (problem.status === "failed") return `${problem.displayName} konnte nicht ausgewertet werden`
  return `${problem.displayName} noch nicht ausgewertet`
}

/**
 * M6 (QA 17 Dec 2026): the one count of open Absetzungen of a month. Step 2
 * (header and body) and the Übersicht tile show this number; the sidebar pill
 * counts every month (`allOpenAbsetzungen`, B1). Every
 * Absetzung of the month that is not closed counts, whether it waits for a
 * decision, a patient or a later import: the same population as the cases of
 * GET /reconciliation/cases (step 2 shows them one at a time). When the month
 * cannot be told apart (`statement_registered === null`), all months count.
 */
export function openAbsetzungen(summary: Pick<DashboardSummary, "rzh">): {
  count: number
  overdue: number
  allMonths: boolean
  /** Open Absetzungen of other months (all months minus this one). */
  otherMonths: number
  /** Of `otherMonths`, the ones open for more than 7 days (B1: the Übersicht still warns about them). */
  otherMonthsOverdue: number
} | null {
  const rzh = summary.rzh
  if (!rzh) return null
  const allMonths = rzh.month.statement_registered === null
  const monthOpen = rzh.month.decision_needed + rzh.month.unmatched
  const count = allMonths ? rzh.all.open : monthOpen
  return {
    count,
    overdue: allMonths ? rzh.all.overdue : rzh.month.overdue,
    allMonths,
    otherMonths: allMonths ? 0 : Math.max(0, rzh.all.open - monthOpen),
    otherMonthsOverdue: allMonths ? 0 : Math.max(0, rzh.all.overdue - rzh.month.overdue),
  }
}

/**
 * B1 (PR 21 review): the sidebar pill links to the RZH-Abgleich list, which
 * shows the open Absetzungen of every month, so the pill counts every month
 * too (`rzh.all`), and turns red when any of them is open for more than 7 days.
 */
export function allOpenAbsetzungen(summary: Pick<DashboardSummary, "rzh">): { count: number; overdue: number } | null {
  const rzh = summary.rzh
  if (!rzh) return null
  return { count: rzh.all.open, overdue: rzh.all.overdue }
}

/** "5 Absetzungen offen" */
export function openAbsetzungenText(open: number): string {
  return count(open, "Absetzung offen", "Absetzungen offen")
}

function rzhStep(summary: DashboardSummary, href: ReturnType<typeof links>, importStarted: boolean): Omit<MonthStep, "isNext"> {
  const base = { key: "rzh" as const, number: 2 as const, name: "RZH prüfen" }
  const rzh = summary.rzh
  const open = openAbsetzungen(summary)
  if (!rzh || !open) {
    return { ...base, state: "unavailable", title: "Stand des RZH-Abgleichs nicht verfügbar", details: UNAVAILABLE_DETAIL, href: href.rzhReview, linkLabel: "Öffnen" }
  }
  // Nothing imported yet: the RZH check comes after the import (state A),
  // whatever the backend says about statement_registered.
  if (!importStarted) {
    return { ...base, state: "open", title: "RZH-Datei erfassen", details: [{ text: "Nach dem Import" }], href: href.rzhRegister, linkLabel: "Öffnen" }
  }
  // Not derivable for this month: fall back to all months (dashboard.md §3.3).
  const allMonths = open.allMonths
  const scope: DetailPart[] = allMonths ? [{ text: "alle Monate" }] : []
  // The files of the month that need a look, by name (two RZH batches: one can be fine, the other not).
  const problems = allMonths ? [] : rzhFileProblems(summary)
  const fileParts: DetailPart[] = problems.map((p) => ({ text: rzhFileText(p), tone: "warning" }))
  const filesNeedingReview = allMonths ? 0 : Math.max(problems.length, rzh.month.files_needing_review)

  if (rzh.month.statement_registered === false && open.count === 0) {
    return {
      ...base,
      state: "open",
      title: `RZH-Datei für ${billingMonthLabel(summary.month)} erfassen`,
      details: fileParts.length ? fileParts.map(({ text }) => ({ text })) : [{ text: "Noch nicht erfasst" }],
      href: href.rzhRegister,
      linkLabel: "Erfassen",
    }
  }
  // Never "Erledigt" while an Absetzung is open (M6), also one that waits for a later import.
  if (open.count > 0 || filesNeedingReview > 0) {
    const details: DetailPart[] = []
    let title: string
    if (open.count > 0) {
      title = openAbsetzungenText(open.count)
      if (open.overdue > 0) details.push({ text: `davon ${n(open.overdue)} seit mehr als 7 Tagen`, tone: "warning" })
    } else if (problems.length === 1) {
      title = rzhFileText(problems[0])
    } else if (problems.length > 1) {
      title = `${n(problems.length)} Abrechnungsdateien prüfen`
    } else {
      title = "RZH-Datei manuell prüfen"
    }
    if (problems.length > 0 && (open.count > 0 || problems.length > 1)) {
      details.push(...fileParts)
    } else if (problems.length === 0 && filesNeedingReview > 0 && open.count > 0) {
      details.push({ text: "RZH-Datei manuell prüfen", tone: "warning" })
    }
    return {
      ...base,
      state: "needs_attention",
      title,
      details: [...details, ...scope],
      href: open.count > 0 ? href.rzhReview : href.rzhRegister,
      linkLabel: "Prüfen",
    }
  }
  return { ...base, state: "done", title: "RZH-Datei geprüft", details: [{ text: "Keine offenen Absetzungen" }, ...scope], href: href.rzhReview, linkLabel: "Ansehen" }
}

function correctionsStep(summary: DashboardSummary, href: ReturnType<typeof links>, importDone: boolean): Omit<MonthStep, "isNext"> {
  const base = { key: "corrections" as const, number: 3 as const, name: "Leistungen korrigieren" }
  const c = summary.corrections
  if (!c) {
    return { ...base, state: "unavailable", title: "Stand der Rechnungsentwürfe nicht verfügbar", details: UNAVAILABLE_DETAIL, href: href.drafts, linkLabel: "Öffnen" }
  }
  const issued = summary.invoices?.issued ?? 0
  const draftsPart: DetailPart[] = c.drafts > 0 ? [{ text: `${count(c.drafts, "Rechnungsentwurf", "Rechnungsentwürfe")} angelegt` }] : []
  // Held-back late blocks already decided this month (backend PR 16).
  const lateDone: DetailPart[] = [
    ...((c.late_blocks_nachberechnung ?? 0) > 0 ? [{ text: count(c.late_blocks_nachberechnung ?? 0, "Nachberechnung", "Nachberechnungen") }] : []),
    ...((c.late_blocks_closed ?? 0) > 0 ? [{ text: `${n(c.late_blocks_closed ?? 0)} ohne Rechnung abgeschlossen` }] : []),
  ]

  if (!importDone && c.drafts + issued === 0) {
    return { ...base, state: "open", title: "Leistungen prüfen und korrigieren", details: [{ text: "Nach dem Import" }], href: href.drafts, linkLabel: "Öffnen" }
  }
  if (c.late_blocks_held_back > 0) {
    const details = [...draftsPart]
    if (c.sgbxi_unprepared > 0) details.push({ text: `${count(c.sgbxi_unprepared, "SGB-XI-Leistung", "SGB-XI-Leistungen")} ohne Rechnungsentwurf` })
    return {
      ...base,
      state: "needs_attention",
      title: `${count(c.late_blocks_held_back, "nachgereichte Leistung", "nachgereichte Leistungen")} zu entscheiden`,
      details: [...details, ...lateDone],
      href: href.lateBlocks,
      linkLabel: "Prüfen",
    }
  }
  if (c.sgbxi_unprepared > 0) {
    return {
      ...base,
      state: "in_progress",
      title: `${count(c.sgbxi_unprepared, "SGB-XI-Leistung", "SGB-XI-Leistungen")} ohne Rechnungsentwurf`,
      details: draftsPart,
      href: href.drafts,
      linkLabel: "Anlegen",
    }
  }
  if (c.drafts > 0) {
    return {
      ...base,
      state: "done",
      title: `${count(c.drafts, "Rechnungsentwurf", "Rechnungsentwürfe")} angelegt`,
      details: [{ text: "Vor dem Ausstellen prüfen" }, ...lateDone],
      href: href.drafts,
      linkLabel: "Ansehen",
    }
  }
  return {
    ...base,
    state: "done",
    title: issued > 0 ? "Alle Leistungen abgerechnet" : "Keine Rechnungsentwürfe nötig",
    details: lateDone,
    href: href.drafts,
    linkLabel: "Ansehen",
  }
}

function issueStep(
  summary: DashboardSummary,
  href: ReturnType<typeof links>,
  importDone: boolean,
  correctionsDone: boolean
): Omit<MonthStep, "isNext"> {
  const base = { key: "issue" as const, number: 4 as const, name: "Rechnungen ausstellen" }
  const inv = summary.invoices
  const c = summary.corrections
  if (!inv || !c) {
    return { ...base, state: "unavailable", title: "Stand der Rechnungen nicht verfügbar", details: UNAVAILABLE_DETAIL, href: href.issue, linkLabel: "Öffnen" }
  }
  if (inv.issue_failed > 0) {
    return {
      ...base,
      state: "needs_attention",
      title: `${count(inv.issue_failed, "Rechnung konnte", "Rechnungen konnten")} nicht ausgestellt werden`,
      details: [{ text: "Die Rechnungsnummern bleiben erhalten." }],
      href: href.issue,
      linkLabel: "Ausstellen",
    }
  }
  if (inv.issued === 0 && c.drafts === 0 && !correctionsDone) {
    return {
      ...base,
      state: "open",
      title: "Rechnungen ausstellen",
      details: [{ text: importDone ? "Nach den Rechnungsentwürfen" : "Nach dem Import" }],
      href: href.issue,
      linkLabel: "Öffnen",
    }
  }
  if (c.drafts > 0) {
    return {
      ...base,
      state: "in_progress",
      title: `${count(c.drafts, "Rechnungsentwurf", "Rechnungsentwürfe")} bereit zum Ausstellen`,
      details: inv.issued > 0 ? [{ text: `${count(inv.issued, "Rechnung", "Rechnungen")} bereits ausgestellt` }] : [],
      href: href.issue,
      linkLabel: "Ausstellen",
    }
  }
  if (inv.issued > 0) {
    const when = date(inv.last_issued_at)
    return {
      ...base,
      state: "done",
      title: `${count(inv.issued, "Rechnung", "Rechnungen")} ausgestellt · ${euroFromCents(inv.issued_total_cents)}`,
      details: when ? [{ text: `am ${when}` }] : [],
      href: href.billing,
      linkLabel: "Ansehen",
    }
  }
  return { ...base, state: "done", title: "Keine Rechnungen nötig", details: [], href: href.issue, linkLabel: "Ansehen" }
}

// ---------- overview ----------

export interface MonthOverviewOptions {
  /**
   * Issued, unsent invoices of this month: `totals.count` of `GET /invoices` for the month with the
   * "Ausgestellt" chip, the list the row opens. The summary's `receivables.issued_not_sent` covers
   * all months, so it is not used here. `null`/missing while unknown: no row.
   */
  issuedNotSentThisMonth?: number | null
}

export function deriveMonthOverview(summary: DashboardSummary, options: MonthOverviewOptions = {}): MonthOverview {
  const href = links(summary)
  const s1 = importStep(summary, href)
  const importStarted = !!summary.import?.last_import_at
  const s2 = rzhStep(summary, href, importStarted)
  const s3 = correctionsStep(summary, href, s1.state === "done")
  const s4 = issueStep(summary, href, s1.state === "done", s3.state === "done")
  const raw = [s1, s2, s3, s4]

  // First step (1 → 4) that is not done, strictly in order. Unavailable steps
  // are skipped: the dashboard cannot say what to do there.
  const nextIndex = raw.findIndex((step) => step.state !== "done" && step.state !== "unavailable")
  const steps: MonthStep[] = raw.map((step, i) => ({ ...step, isNext: i === nextIndex }))
  const nextStep = nextIndex >= 0 ? steps[nextIndex] : null
  // Spec "Changes to existing screens": the primary action is "Monat
  // abschließen" and lands on the first open step.
  const next: NextAction | null = nextStep
    ? { step: nextStep.key, label: "Monat abschließen", href: closingHref(summary.month, STEP_ANCHORS[nextStep.key]) }
    : null
  const allDone = steps.every((step) => step.state === "done")

  return { steps, next, allDone, rows: buildRows(summary, steps, allDone, options.issuedNotSentThisMonth ?? 0) }
}

function stepTone(step: MonthStep): RowTone {
  if (step.state === "done") return "done"
  if (step.state === "needs_attention") return step.key === "issue" ? "danger" : "warning"
  if (step.isNext) return "next"
  return "neutral"
}

function stepRow(step: MonthStep): TodoRow {
  return {
    key: `step-${step.key}`,
    tone: stepTone(step),
    title: step.title,
    details: [{ text: `Schritt ${step.number} · ${step.name}` }, ...step.details],
    href: step.href,
    linkLabel: step.linkLabel,
    step,
  }
}

/**
 * "Zu erledigen" (review D1): only rows that need an action, in this order:
 * this month's open steps 1 → 4, then this month's unsent invoices, then
 * other months, then items across months (Entlastung, outdated PDFs). Steps
 * that are done leave the list (they show on "Monat abschließen"), and steps
 * that cannot start yet ("Nach dem Import") are not to-dos. A step whose
 * section is unavailable keeps its "nicht verfügbar" row.
 */
function buildRows(summary: DashboardSummary, steps: MonthStep[], allDone: boolean, notSent: number): TodoRow[] {
  const rows: TodoRow[] = []
  const href = links(summary)

  if (allDone) {
    const following = shiftBillingMonth(summary.month, 1)
    const followingImported = (summary.months_with_import ?? []).includes(following)
    rows.push({
      key: "all-done",
      tone: "success",
      title: `Für ${billingMonthLabel(summary.month)} ist nichts mehr zu tun.`,
      details: [{ text: "Alle vier Schritte sind erledigt." }],
      ...(followingImported
        ? { href: `/dashboard?monat=${following}`, linkLabel: "Nächsten Monat öffnen" }
        : {}),
    })
  }

  rows.push(
    ...steps
      // A section the summary could not load stays as its "… nicht verfügbar · Öffnen" row.
      .filter((step) => step.state === "unavailable" || (step.state !== "done" && blockedBy(step.key, summary) === null))
      .map(stepRow)
  )

  if (notSent > 0) {
    rows.push({
      key: "issued-not-sent",
      tone: "neutral",
      title: `${count(notSent, "Rechnung", "Rechnungen")} ausgestellt, noch nicht versendet`,
      details: [
        { text: `für ${billingMonthLabel(summary.month)}` },
        { text: "Nach dem Versand unter „Rechnungen“ als versendet markieren" },
      ],
      href: href.billingUnsent,
      linkLabel: "Öffnen",
    })
  }

  const unfinished = (summary.unfinished_months ?? []).filter((m) => compareBillingMonths(m, summary.month) < 0)
  if (unfinished.length > 0) {
    const [newest, ...older] = unfinished
    rows.push({
      key: "unfinished-months",
      tone: "warning",
      title: `${billingMonthLabel(newest)} ist noch nicht abgeschlossen`,
      details: older.length
        ? [{ text: `Auch offen: ${listFormat.format(older.map(billingMonthLabel))}` }]
        : [{ text: "Rechnungsentwürfe, zurückgehaltene Leistungen oder fehlende Rechnungen" }],
      href: `/dashboard?monat=${newest}`,
      linkLabel: "Öffnen",
    })
  }

  const released = summary.invoices?.entlastung_confirmed_ready ?? 0
  if (released > 0) {
    rows.push({
      key: "entlastung-released",
      tone: "neutral",
      title: `${count(released, "Entlastungsrechnung", "Entlastungsrechnungen")} freigegeben, noch nicht ausgestellt`,
      details: [{ text: "Im RZH-Abgleich ausstellen" }],
      href: href.rzhReleased,
      linkLabel: "Öffnen",
    })
  }

  // V6: issued, unsent invoices whose lines changed after their PDF was created.
  const outdated = summary.invoices?.pdf_outdated ?? 0
  if (outdated > 0) {
    rows.push({
      key: "pdf-outdated",
      tone: "warning",
      title: `${count(outdated, "PDF zeigt", "PDFs zeigen")} noch alte Beträge`,
      details: [{ text: "Unter „Rechnungen“ neu erstellen; die Rechnungsnummern bleiben" }],
      // Outdated PDFs are issued, unsent invoices: only those rows (fe10 N8).
      href: `${href.billing}&status=ausgestellt`,
      linkLabel: "Öffnen",
    })
  }

  return rows
}

// ---------- "Monat abschließen": which step can be opened (spec BR-3) ----------

/**
 * Hard dependencies only (spec BR-3): step 2 and 3 need the import, step 4
 * needs drafts. Step 2 itself is soft: it never blocks step 3 or 4. Returns
 * what the step waits for ("Nach dem Import"), or null when it can be opened.
 */
export function blockedBy(key: StepKey, summary: DashboardSummary): string | null {
  const imp = summary.import
  const importStarted = !!imp?.last_import_at
  const sgbxiImported = !!imp?.modes.sgbxi?.imported
  const drafts = summary.corrections?.drafts ?? 0
  const issued = summary.invoices?.issued ?? 0
  const failed = summary.invoices?.issue_failed ?? 0
  if (key === "rzh") return importStarted ? null : "Nach dem Import"
  if (key === "corrections") {
    if (drafts + issued > 0) return null
    if (!importStarted) return "Nach dem Import"
    return sgbxiImported ? null : "Nach Schritt 1"
  }
  if (key === "issue") {
    if (drafts + issued + failed > 0) return null
    return importStarted ? "Nach Schritt 3" : "Nach dem Import"
  }
  return null
}

/**
 * "Weiter" under step 1 only once SGB XI and Entlastungsleistung have run:
 * right after the upload, "Alle importieren" is the one next action, and the
 * RZH check needs the Entlastung run to have matched Absetzungen (spec §6 Q3).
 */
export function canLeaveStep(key: StepKey, summary: DashboardSummary): boolean {
  if (key !== "import") return true
  return REQUIRED_MODES.every((mode) => importedOnEveryFile(summary, mode))
}

/** First step that is not done and can be worked on; step 1 when nothing is open. */
export function firstOpenStep(steps: Pick<MonthStep, "key" | "state">[], summary: DashboardSummary): StepKey {
  const step = steps.find((s) => s.state !== "done" && s.state !== "unavailable" && !blockedBy(s.key, summary))
  return step?.key ?? "import"
}
