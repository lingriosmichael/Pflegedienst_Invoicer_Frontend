import * as React from "react"
import { CircleX, TriangleAlert } from "lucide-react"

import { cn } from "@/lib/utils"

/** Tones from components.md §2. There is no `info` tone: use `accent`. */
type StatusTone = "neutral" | "accent" | "success" | "warning" | "danger"

const TONE_CLASSES: Record<StatusTone, string> = {
  neutral: "border border-border-default bg-surface-subtle text-text-secondary",
  accent: "bg-primary-soft text-primary",
  success: "bg-green-soft text-success-foreground",
  warning: "bg-amber-soft text-warning-foreground",
  danger: "bg-red-soft text-danger-foreground",
}

interface StatusDefinition {
  label: string
  tone: StatusTone
}

/**
 * Rechnungsstatus (`billing_details.billing_status`), glossary-de.md §5.1.
 * `invoice_needed` splits on whether an invoice number exists: use
 * {@link billingStatus} instead of reading this map directly.
 */
const BILLING_STATUS: Record<string, StatusDefinition> = {
  "": { label: "Ohne Status", tone: "neutral" },
  invoice_needed: { label: "Entwurf", tone: "neutral" },
  issued: { label: "Ausgestellt", tone: "accent" },
  issue_failed: { label: "Ausstellung fehlgeschlagen", tone: "danger" },
  sent: { label: "Versendet", tone: "accent" },
  paid: { label: "Bezahlt", tone: "success" },
  covered_insurance: { label: "Von der Kasse gedeckt", tone: "neutral" },
  not_needed: { label: "Keine Rechnung nötig", tone: "neutral" },
  awaiting_reconciliation: { label: "Wartet auf RZH", tone: "neutral" },
  storniert: { label: "Storniert", tone: "neutral" },
}

/**
 * `pdfState` (from the backend's `pdf_state`) turns a number without a PDF that
 * was never rendered into "Ausstellung fehlgeschlagen" (glossary §5.1).
 */
function billingStatus(status: string, invoiceNumber?: string | number | null, pdfState?: string | null): StatusDefinition {
  if (status === "invoice_needed" && invoiceNumber && pdfState === "missing") return BILLING_STATUS.issue_failed
  if (status === "invoice_needed" && invoiceNumber) return BILLING_STATUS.issued
  return BILLING_STATUS[status] ?? { label: status, tone: "neutral" }
}

/** RZH-Abgleich, glossary-de.md §5.2. Keyed by backend field, then value. */
const RZH_STATUS = {
  parse_status: {
    registered: { label: "Registriert", tone: "neutral" },
    parsed: { label: "Ausgewertet", tone: "success" },
    incomplete: { label: "Manuell prüfen", tone: "warning" },
  },
  match_status: {
    matched: { label: "Zugeordnet", tone: "success" },
    ambiguous: { label: "Mehrdeutig", tone: "warning" },
    unmatched: { label: "Nicht zugeordnet", tone: "neutral" },
  },
  apply_status: {
    open: { label: "Zu prüfen", tone: "warning" },
    reviewed: { label: "Bestätigt", tone: "accent" },
    applied: { label: "Checkpoint angewendet", tone: "success" },
    dismissed: { label: "Erledigt (ohne Aktion)", tone: "neutral" },
  },
} satisfies Record<string, Record<string, StatusDefinition>>

/**
 * Abgleichsstatus of a billing row (`billing_details.reconciliation_status`),
 * Entlastungsleistung only. Not in glossary-de.md yet: wording proposed here.
 */
const RECONCILIATION_STATUS = {
  assumed_covered_until_rzh: { label: "Gedeckt bis zum RZH-Abgleich", tone: "neutral" },
  confirmed_limit_partial: { label: "Privatanteil bestätigt, teilweise gedeckt", tone: "accent" },
  confirmed_limit_full: { label: "Privatanteil bestätigt, nicht gedeckt", tone: "accent" },
} satisfies Record<string, StatusDefinition>

/** Step states on the dashboard, glossary-de.md §5.4. */
const STEP_STATE = {
  open: { label: "Offen", tone: "neutral" },
  in_progress: { label: "In Arbeit", tone: "accent" },
  needs_attention: { label: "Klärung nötig", tone: "warning" },
  done: { label: "Erledigt", tone: "success" },
} satisfies Record<string, StatusDefinition>

/** Looks up a backend value; unknown values render neutral with the raw value. */
function statusFor(map: Record<string, StatusDefinition>, value: string | null | undefined): StatusDefinition {
  const key = value ?? ""
  return map[key] ?? { label: key || "–", tone: "neutral" }
}

const TONE_ICONS: Partial<Record<StatusTone, typeof TriangleAlert>> = {
  warning: TriangleAlert,
  danger: CircleX,
}

/**
 * Pill for a status. Not a button: put actions next to it, never on it.
 * Pass either `status` (a definition from the maps above) or `tone` + children.
 */
function StatusBadge({
  className,
  tone,
  status,
  icon = false,
  children,
  ...props
}: React.ComponentProps<"span"> & {
  tone?: StatusTone
  status?: StatusDefinition
  /** Leading 14 px icon; only shown for `warning` and `danger`. */
  icon?: boolean
}) {
  const resolvedTone = status?.tone ?? tone ?? "neutral"
  const Icon = icon ? TONE_ICONS[resolvedTone] : undefined
  return (
    <span
      data-slot="status-badge"
      className={cn(
        "inline-flex h-6 w-fit shrink-0 items-center gap-1 rounded-full px-2.5 text-label font-medium whitespace-nowrap",
        TONE_CLASSES[resolvedTone],
        className
      )}
      {...props}
    >
      {Icon && <Icon className="size-3.5" strokeWidth={1.75} aria-hidden="true" />}
      {children ?? status?.label}
    </span>
  )
}

export { StatusBadge, BILLING_STATUS, RZH_STATUS, RECONCILIATION_STATUS, STEP_STATE, billingStatus, statusFor }
export type { StatusTone, StatusDefinition }
