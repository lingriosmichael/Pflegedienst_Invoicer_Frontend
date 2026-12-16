import Link from "next/link";
import { ChevronRight, CircleCheck } from "lucide-react";

import type { RowTone, StepState, TodoRow } from "@/lib/month-steps";
import { cn } from "@/lib/utils";
import { Skeleton } from "@/components/ui/skeleton";
import { STEP_STATE, StatusBadge, type StatusDefinition } from "@/components/ui/status-badge";

const DOT: Record<Exclude<RowTone, "success">, string> = {
  next: "bg-amber",
  warning: "bg-amber",
  danger: "bg-red",
  neutral: "bg-primary-border",
  done: "bg-text-disabled",
};

const STEP_STATUS: Record<StepState, StatusDefinition> = {
  ...STEP_STATE,
  unavailable: { label: "Nicht verfügbar", tone: "neutral" },
};

function Row({ row }: { row: TodoRow }) {
  const done = row.tone === "done";
  return (
    <li className={cn("relative flex items-center gap-3 px-4 py-4 sm:px-6", row.href && "transition-colors duration-150 hover:bg-surface-hover motion-reduce:transition-none")}>
      {row.tone === "success" ? (
        // Same 8 px column as the dots, so every title starts at the same x.
        <span className="flex w-2 shrink-0 justify-center" aria-hidden="true">
          <CircleCheck className="size-4 shrink-0 text-green" strokeWidth={2} />
        </span>
      ) : (
        <span className={cn("size-2 shrink-0 rounded-full", DOT[row.tone])} aria-hidden="true" />
      )}
      <div className="min-w-0 flex-1">
        <p className={cn("text-title font-semibold", done ? "text-text-secondary" : "text-text-primary")}>
          {row.step?.isNext && <span className="sr-only">Nächster Schritt: </span>}
          {row.title}
        </p>
        {row.details.length > 0 && (
          <p className="mt-0.5 text-label text-text-secondary">
            {row.details.map((part, i) => (
              <span key={i} className={cn(part.tone === "warning" && "font-medium text-warning-foreground")}>
                {i > 0 && " · "}
                {part.text}
              </span>
            ))}
          </p>
        )}
      </div>
      {row.step && <StatusBadge status={STEP_STATUS[row.step.state]} className="max-sm:hidden" />}
      {row.href && row.linkLabel && (
        <Link
          href={row.href}
          className="flex shrink-0 items-center gap-1 rounded-sm text-title font-semibold text-primary outline-none after:absolute after:inset-0 hover:text-primary-hover focus-visible:after:ring-2 focus-visible:after:ring-primary focus-visible:after:ring-inset"
        >
          {row.linkLabel}
          <span className="sr-only">: {row.title}</span>
          <ChevronRight className="size-4" strokeWidth={2} aria-hidden="true" />
        </Link>
      )}
    </li>
  );
}

/**
 * "Zu erledigen" as one bordered list (Michael's mockup): coloured dot, title,
 * detail line, and a text link. The whole row is clickable through its link,
 * one tab stop per row.
 */
export function TodoList({ rows }: { rows: TodoRow[] }) {
  return (
    <ul className="panel divide-y divide-border-subtle overflow-hidden">
      {rows.map((row) => (
        <Row key={row.key} row={row} />
      ))}
    </ul>
  );
}

export function TodoListSkeleton() {
  return (
    <ul className="panel divide-y divide-border-subtle" aria-hidden="true">
      {Array.from({ length: 4 }).map((_, i) => (
        <li key={i} className="flex items-center gap-3 px-4 py-4 sm:px-6">
          <span className="size-2 shrink-0 rounded-full bg-border-default" />
          <div className="flex flex-1 flex-col gap-1.5">
            <Skeleton className="h-4 w-72 max-w-full" />
            <Skeleton className="h-3.5 w-48 max-w-full" />
          </div>
          <Skeleton className="h-4 w-16" />
        </li>
      ))}
    </ul>
  );
}
