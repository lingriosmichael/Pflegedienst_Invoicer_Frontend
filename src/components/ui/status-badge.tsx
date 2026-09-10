import * as React from "react"

import { cn } from "@/lib/utils"

type StatusTone = "success" | "neutral" | "warning" | "danger" | "info" | "accent"

const TONE_CLASSES: Record<StatusTone, string> = {
  success: "bg-green-soft text-green",
  neutral: "bg-surface-subtle text-text-secondary",
  warning: "bg-amber-soft text-amber",
  danger: "bg-red-soft text-red",
  info: "bg-blue-soft text-blue",
  accent: "bg-primary-soft text-primary",
}

/** Maps the German status labels used across the app to a visual tone. */
const LABEL_TONES: Record<string, StatusTone> = {
  Aktiv: "success",
  Inaktiv: "neutral",
  Offen: "warning",
  Bezahlt: "success",
  Entwurf: "accent",
  Überfällig: "danger",
  Versendet: "info",
}

function toneForLabel(label: string): StatusTone {
  return LABEL_TONES[label] ?? "neutral"
}

function StatusBadge({
  className,
  tone,
  children,
  ...props
}: React.ComponentProps<"span"> & { tone?: StatusTone }) {
  const resolvedTone = tone ?? (typeof children === "string" ? toneForLabel(children) : "neutral")
  return (
    <span
      data-slot="status-badge"
      className={cn(
        "inline-flex h-5.5 w-fit shrink-0 items-center rounded-full px-2.5 py-0.5 text-xs font-medium whitespace-nowrap",
        TONE_CLASSES[resolvedTone],
        className
      )}
      {...props}
    >
      {children}
    </span>
  )
}

export { StatusBadge, toneForLabel }
export type { StatusTone }
