"use client";

import type { ReactNode, Ref } from "react";
import { Check, ChevronDown, ChevronUp, TriangleAlert } from "lucide-react";

import type { StepState } from "@/lib/month-steps";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { STEP_STATE, StatusBadge, type StatusDefinition } from "@/components/ui/status-badge";

const STEP_STATUS: Record<StepState, StatusDefinition> = {
  ...STEP_STATE,
  unavailable: { label: "Nicht verfügbar", tone: "neutral" },
};

/**
 * One of the four steps of "Monat abschließen" (spec BR-2): "Schritt n von 4",
 * name, state badge and a one-line result. Open steps show their body and the
 * footer ("Weiter: …"); collapsed steps show "Ansehen". A blocked step (hard
 * dependency, BR-3) cannot be opened and says what it waits for.
 */
export function StepSection({
  anchor,
  number,
  name,
  state,
  isNext = false,
  result,
  open,
  blockedBy,
  onToggle,
  headingRef,
  footer,
  footerStart,
  children,
}: {
  anchor: string;
  number: 1 | 2 | 3 | 4;
  name: string;
  state: StepState;
  /** The month's next step: number with a teal ring (M1). */
  isNext?: boolean;
  /** One line, e.g. "Importiert am 16.12.2026: 58 übernommen". */
  result: ReactNode;
  open: boolean;
  /** "Nach dem Import", "Nach Schritt 3": shown instead of the result. */
  blockedBy?: string | null;
  onToggle: () => void;
  headingRef?: Ref<HTMLHeadingElement>;
  /** The step's primary or "Weiter: …", right in the footer row (M3). */
  footer?: ReactNode;
  /** Secondary actions, left in the same footer row (M3). */
  footerStart?: ReactNode;
  children?: ReactNode;
}) {
  const headingId = `schritt-${anchor}`;
  const bodyId = `schritt-${anchor}-inhalt`;
  const done = state === "done";
  const attention = state === "needs_attention";
  const isOpen = open && !blockedBy;

  return (
    <section id={anchor} aria-labelledby={headingId} className="panel scroll-mt-20 lg:scroll-mt-8">
      <div className="flex items-start gap-4 px-4 py-4 sm:px-6 sm:py-5">
        {/* M1: the marker shows the state (dashboard.md §3.2); open or closed changes nothing. */}
        <span
          aria-hidden="true"
          className={cn(
            "mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full text-table font-semibold tabular-nums",
            done
              ? "bg-green-soft text-success-foreground"
              : attention
                ? "bg-amber-soft text-warning-foreground"
                : isNext
                  ? "bg-surface text-primary ring-2 ring-primary"
                  : state === "in_progress"
                    ? "border border-primary-border bg-primary-soft text-primary"
                    : "border border-border-default bg-surface-subtle text-text-secondary"
          )}
        >
          {done ? (
            <Check className="size-4" strokeWidth={2.25} />
          ) : attention ? (
            <TriangleAlert className="size-4" strokeWidth={2} />
          ) : (
            number
          )}
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-caption font-medium text-text-secondary">Schritt {number} von 4</p>
          <h2
            id={headingId}
            ref={headingRef}
            tabIndex={-1}
            className="text-section font-semibold text-text-primary outline-none focus-visible:rounded-sm focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
          >
            {name}
          </h2>
          <p className={cn("mt-0.5 text-label", blockedBy ? "text-text-disabled" : "text-text-secondary")}>
            {blockedBy ?? result}
          </p>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-2 sm:flex-row sm:items-center sm:gap-3">
          <StatusBadge status={STEP_STATUS[state]} />
          {!blockedBy && (
            // M2: one toggle, the same look open and closed.
            <Button
              variant="ghost"
              size="sm"
              aria-expanded={isOpen}
              aria-controls={bodyId}
              onClick={onToggle}
              className="text-primary hover:bg-surface-hover hover:text-primary aria-expanded:bg-transparent aria-expanded:text-primary aria-expanded:hover:bg-surface-hover"
            >
              {isOpen ? "Einklappen" : "Ansehen"}
              {isOpen ? <ChevronUp aria-hidden="true" strokeWidth={1.75} /> : <ChevronDown aria-hidden="true" strokeWidth={1.75} />}
              <span className="sr-only">: Schritt {number}, {name}</span>
            </Button>
          )}
        </div>
      </div>
      {/* Stays mounted while collapsed: an import keeps running and keeps its state. */}
      <div
        id={bodyId}
        hidden={!isOpen}
        // --flush-*: tables in a step run to the card's edges (G3).
        className="flex flex-col gap-5 border-t border-border-subtle px-4 py-5 [--flush-l:--spacing(4)] [--flush-r:--spacing(4)] sm:px-6 sm:pl-18 sm:[--flush-l:--spacing(18)] sm:[--flush-r:--spacing(6)]"
      >
        {children}
        {/* M3: one footer row per open step: secondary actions left, the step's way on right. */}
        {(footer || footerStart) && (
          <div className="flex flex-col-reverse gap-3 border-t border-border-subtle pt-4 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-3">{footerStart}</div>
            <div className="flex flex-wrap items-center gap-3 sm:ml-auto">{footer}</div>
          </div>
        )}
      </div>
    </section>
  );
}

/** Loading: the four steps at their collapsed size, no placeholder text. */
export function StepSectionSkeleton() {
  return (
    <div className="panel flex items-start gap-4 px-4 py-4 sm:px-6 sm:py-5" aria-hidden="true">
      <Skeleton className="mt-0.5 size-8 shrink-0 rounded-full" />
      <div className="flex flex-1 flex-col gap-1.5">
        <Skeleton className="h-3 w-24" />
        <Skeleton className="h-5 w-48 max-w-full" />
        <Skeleton className="h-3.5 w-72 max-w-full" />
      </div>
      <Skeleton className="h-6 w-20 rounded-full" />
    </div>
  );
}
