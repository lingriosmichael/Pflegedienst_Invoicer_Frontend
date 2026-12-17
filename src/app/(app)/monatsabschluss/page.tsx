"use client";

import { Suspense, useEffect, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ArrowRight, CircleAlert, CircleCheck } from "lucide-react";

import type { DashboardSummary } from "@/lib/api";
import { billingMonthLabel, resolveClosingMonth } from "@/lib/billing-month";
import { importResultLine } from "@/lib/import-step";
import { isMonthDone, monthDoneLines } from "@/lib/month-issue";
import { deriveMonthOverview, REQUIRED_MODES, STEP_ANCHORS, type MonthStep, type StepKey } from "@/lib/month-steps";
import { useDashboardSummary } from "@/lib/use-dashboard-summary";
import { cn } from "@/lib/utils";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { ClosingMonthSelect } from "@/components/monatsabschluss/closing-month-select";
import { CorrectionsStep } from "@/components/monatsabschluss/corrections-step";
import { ImportStep } from "@/components/monatsabschluss/import-step";
import { invoiceListHref, IssueStep } from "@/components/monatsabschluss/issue-step";
import { RzhStep } from "@/components/monatsabschluss/rzh-step";
import { StepSection, StepSectionSkeleton } from "@/components/monatsabschluss/step-section";
import { useMonthDrafts } from "@/components/monatsabschluss/use-month-drafts";

const STEP_ORDER: StepKey[] = ["import", "rzh", "corrections", "issue"];
const STEP_NAMES: Record<StepKey, string> = {
  import: "Import",
  rzh: "RZH prüfen",
  corrections: "Leistungen korrigieren",
  issue: "Rechnungen ausstellen",
};
/**
 * One help line per step (audit X5). Step 2 explains RZH in its own body.
 * The full guide is the "Hilfe" page.
 */
const STEP_HELP: Partial<Record<StepKey, string>> = {
  import:
    "Laden Sie die Abrechnungsdatei des Rechenzentrums für diesen Monat hoch und importieren Sie alle Pflegekonten. Bereits übernommene Einträge werden erkannt und nicht doppelt angelegt.",
  corrections:
    "Prüfen Sie die Rechnungsentwürfe, bevor Sie sie ausstellen. Noch hat keine Rechnung eine Nummer; Mengen und Leistungen lassen sich ändern.",
  issue:
    "Beim Ausstellen bekommt jede Rechnung eine feste Rechnungsnummer und ein PDF. Die App fragt vorher noch einmal nach.",
};
const ANCHOR_TO_STEP = Object.fromEntries(STEP_ORDER.map((key) => [STEP_ANCHORS[key], key])) as Record<string, StepKey>;

function nextStepOf(key: StepKey): StepKey | null {
  return STEP_ORDER[STEP_ORDER.indexOf(key) + 1] ?? null;
}

function oneLine(step: MonthStep): string {
  return [step.title, ...step.details.map((part) => part.text)].join(" · ");
}

/**
 * Hard dependencies only (spec BR-3): step 2 and 3 need the import, step 4
 * needs drafts. Step 2 itself is soft: it never blocks step 3 or 4.
 */
function blockedBy(key: StepKey, summary: DashboardSummary): string | null {
  const imp = summary.import;
  const importStarted = !!imp?.last_import_at;
  const sgbxiImported = !!imp?.modes.sgbxi?.imported;
  const drafts = summary.corrections?.drafts ?? 0;
  const issued = summary.invoices?.issued ?? 0;
  const failed = summary.invoices?.issue_failed ?? 0;
  if (key === "rzh") return importStarted ? null : "Nach dem Import";
  if (key === "corrections") {
    if (drafts + issued > 0) return null;
    if (!importStarted) return "Nach dem Import";
    return sgbxiImported ? null : "Nach Schritt 1";
  }
  if (key === "issue") {
    if (drafts + issued + failed > 0) return null;
    return importStarted ? "Nach Schritt 3" : "Nach dem Import";
  }
  return null;
}

/**
 * "Weiter" under step 1 only once SGB XI and Entlastungsleistung have run:
 * right after the upload, "Alle importieren" is the one next action, and the
 * RZH check needs the Entlastung run to have matched Absetzungen (spec §6 Q3).
 */
function canLeaveStep(key: StepKey, summary: DashboardSummary): boolean {
  if (key !== "import") return true;
  return REQUIRED_MODES.every((mode) => !!summary.import?.modes[mode]?.imported);
}

/** First step that is not done and can be worked on; step 1 when nothing is open. */
function firstOpenStep(steps: MonthStep[], summary: DashboardSummary): StepKey {
  const step = steps.find((s) => s.state !== "done" && s.state !== "unavailable" && !blockedBy(s.key, summary));
  return step?.key ?? "import";
}

function readHashStep(): StepKey | null {
  return ANCHOR_TO_STEP[window.location.hash.slice(1)] ?? null;
}

function subscribeHash(onChange: () => void) {
  window.addEventListener("hashchange", onChange);
  return () => window.removeEventListener("hashchange", onChange);
}

function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function MonthClosing() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const month = resolveClosingMonth(searchParams.get("monat"));
  const monthLabel = billingMonthLabel(month);

  const query = useDashboardSummary(month, { refetchOnMount: "always" });
  const { data, isPending, isError, isPlaceholderData, isFetching, refetch } = query;
  // A failed background refresh keeps the steps on screen (an import may be running).
  const showError = isError && (!data || isPlaceholderData);
  const fresh = data && !isPlaceholderData ? data : undefined;
  const overview = fresh ? deriveMonthOverview(fresh) : null;

  // Open steps: derived from the data until staff open or close one (BR-3).
  // #import, #rzh, #korrigieren, #ausstellen (links from the Übersicht).
  const hashStep = useSyncExternalStore(subscribeHash, readHashStep, () => null);
  const [openState, setOpenState] = useState<{ month: string; open: StepKey[] } | null>(null);
  const [focusTarget, setFocusTarget] = useState<StepKey | null>(null);
  const [importBusy, setImportBusy] = useState(false);
  const [issueBusy, setIssueBusy] = useState(false);
  const headingRefs = useRef<Partial<Record<StepKey, HTMLHeadingElement | null>>>({});
  const stateBeforeAction = useRef<string | null>(null);
  const scrolledToHash = useRef(false);

  // D5: steps 1, 3 and 4 done. Open Absetzungen stay a hint.
  const monthDone = !!overview && isMonthDone(overview.steps);

  const openSteps: StepKey[] =
    openState?.month === month
      ? openState.open
      : overview && fresh
        ? hashStep && !blockedBy(hashStep, fresh)
          ? [hashStep]
          : monthDone
            ? [] // A finished month opens with all steps collapsed (spec step 4, "Month erledigt").
            : [firstOpenStep(overview.steps, fresh)]
        : [];

  // Drafts are created when step 3 or 4 is opened (D3) and shared by both.
  const draftsActive =
    !!fresh && (["corrections", "issue"] as StepKey[]).some((key) => openSteps.includes(key) && !blockedBy(key, fresh));
  const drafts = useMonthDrafts(month, draftsActive, () => void refetch());
  const refreshAll = () => Promise.all([refetch(), drafts.refetch()]);

  // A new anchor while on the page opens that step too.
  useEffect(() => {
    const open = () => {
      const step = readHashStep();
      if (!step) return;
      setOpenState((previous) => ({ month, open: Array.from(new Set([...(previous?.month === month ? previous.open : []), step])) }));
      setFocusTarget(step);
    };
    window.addEventListener("hashchange", open);
    return () => window.removeEventListener("hashchange", open);
  }, [month]);

  // A link with #anchor lands on that step once it exists (it is not there while loading).
  useEffect(() => {
    if (!overview || !hashStep || scrolledToHash.current) return;
    scrolledToHash.current = true;
    document.getElementById(STEP_ANCHORS[hashStep])?.scrollIntoView({ block: "start" });
  }, [overview, hashStep]);

  // Move focus to the heading of the step that was just opened by "Weiter" or auto-advance.
  useEffect(() => {
    if (!focusTarget) return;
    const heading = headingRefs.current[focusTarget];
    if (!heading) return;
    heading.focus({ preventScroll: true });
    heading.closest("section")?.scrollIntoView({ behavior: prefersReducedMotion() ? "auto" : "smooth", block: "start" });
    setFocusTarget(null);
  }, [focusTarget]);

  const setOpen = (open: StepKey[]) => setOpenState({ month, open });

  const toggle = (key: StepKey) =>
    setOpen(openSteps.includes(key) ? openSteps.filter((k) => k !== key) : [...openSteps, key]);

  const advance = (from: StepKey) => {
    const next = nextStepOf(from);
    setOpenState((previous) => {
      const current = previous?.month === month ? previous.open : [from];
      return { month, open: [...current.filter((k) => k !== from && k !== next), ...(next ? [next] : [])] };
    });
    if (next) setFocusTarget(next);
  };

  const changeMonth = (next: string) => {
    const params = new URLSearchParams(searchParams.toString());
    params.set("monat", next);
    setOpenState(null);
    scrolledToHash.current = true;
    // replace: Back leaves the page instead of stepping through months (BR-1).
    router.replace(`${pathname}?${params.toString()}`, { scroll: false });
  };

  const stateOf = (key: StepKey) => overview?.steps.find((step) => step.key === key)?.state ?? null;

  const onImportBusy = (busy: boolean) => {
    if (busy) stateBeforeAction.current = stateOf("import");
    setImportBusy(busy);
  };

  // BR-3: when step 1 or 2 becomes "Erledigt" through an action on this
  // visit, close it and open the next one. Step 3 never moves on by itself:
  // its table is the check, "Weiter" is the way on. Step 4 keeps its result
  // list open.
  const onActionDone = async (key: "import" | "rzh", before: string | null) => {
    const result = await refetch();
    if (!result.data || before === "done") return;
    const after = deriveMonthOverview(result.data).steps.find((step) => step.key === key)?.state;
    if (after === "done") advance(key);
  };

  const onImportActionDone = async () => {
    const before = stateBeforeAction.current;
    stateBeforeAction.current = null;
    await onActionDone("import", before);
  };

  const busy = importBusy || issueBusy;
  const doneLines = fresh ? monthDoneLines(fresh) : null;

  const loading = isPending && !data;

  return (
    <div className="flex flex-col gap-8" aria-busy={isFetching}>
      <PageHeader
        title="Monat abschließen"
        description={
          <>
            Abrechnungsmonat {monthLabel} ·{" "}
            <Link href="/hilfe#monat" className="font-medium text-primary underline-offset-4 hover:underline">
              So funktioniert der Monat
            </Link>
          </>
        }
      />

      <ClosingMonthSelect
        month={month}
        monthsWithImport={data?.months_with_import}
        onChange={changeMonth}
        disabled={busy}
      />

      {monthDone && doneLines && !showError && (
        <Alert variant="success">
          <CircleCheck aria-hidden="true" />
          <AlertTitle>{doneLines.title}</AlertTitle>
          <AlertDescription className="flex flex-col items-start gap-3">
            <span className="tabular-nums">{doneLines.detail}</span>
            {(fresh?.invoices?.issued ?? 0) > 0 && (
              <Link href={invoiceListHref(month)} className={cn(buttonVariants({ variant: "outline" }), "w-fit text-text-primary no-underline!")}>
                Rechnungen ansehen
              </Link>
            )}
          </AlertDescription>
        </Alert>
      )}

      {showError ? (
        <Alert variant="destructive">
          <CircleAlert aria-hidden="true" />
          <AlertTitle>Der Stand für {monthLabel} konnte nicht geladen werden.</AlertTitle>
          <AlertDescription>
            <p className="mb-3!">Bitte versuchen Sie es erneut. Ihre Daten sind davon nicht betroffen.</p>
            <Button variant="outline" className="text-text-primary" onClick={() => refetch()}>
              Erneut versuchen
            </Button>
          </AlertDescription>
        </Alert>
      ) : loading || !overview || !fresh ? (
        <div className="flex flex-col gap-3" aria-hidden="true">
          {STEP_ORDER.map((key) => (
            <StepSectionSkeleton key={key} />
          ))}
        </div>
      ) : (
        <ol className="flex flex-col gap-3" aria-label={`Schritte für ${monthLabel}`}>
          {overview.steps.map((step) => {
            const key = step.key;
            const blocked = blockedBy(key, fresh);
            const next = nextStepOf(key);
            const nextBlocked = next ? blockedBy(next, fresh) : null;
            const running = (key === "import" && importBusy) || (key === "issue" && issueBusy);
            const result = key === "import" && step.state === "done" ? (importResultLine(fresh) ?? oneLine(step)) : oneLine(step);
            return (
              <li key={key}>
                <StepSection
                  anchor={STEP_ANCHORS[key]}
                  number={step.number}
                  name={STEP_NAMES[key]}
                  state={running ? "in_progress" : step.state}
                  result={result}
                  open={openSteps.includes(key)}
                  blockedBy={blocked}
                  onToggle={() => toggle(key)}
                  headingRef={(el) => {
                    headingRefs.current[key] = el;
                  }}
                  help={STEP_HELP[key]}
                  footer={
                    next && !nextBlocked && canLeaveStep(key, fresh) ? (
                      <Button variant="outline" onClick={() => advance(key)} disabled={running}>
                        Weiter: {STEP_NAMES[next]}
                        <ArrowRight aria-hidden="true" />
                      </Button>
                    ) : null
                  }
                >
                  {key === "import" ? (
                    <ImportStep
                      key={month}
                      month={month}
                      summary={fresh}
                      onRefresh={refetch}
                      onActionDone={onImportActionDone}
                      onBusyChange={onImportBusy}
                    />
                  ) : key === "rzh" ? (
                    <RzhStep month={month} summary={fresh} onActionDone={() => onActionDone("rzh", step.state)} />
                  ) : key === "corrections" ? (
                    <CorrectionsStep month={month} summary={fresh} drafts={drafts} onChanged={refreshAll} />
                  ) : (
                    <IssueStep
                      month={month}
                      summary={fresh}
                      drafts={drafts}
                      monthDone={monthDone}
                      onBusyChange={setIssueBusy}
                      onChanged={refreshAll}
                    />
                  )}
                </StepSection>
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}

export default function MonthClosingPage() {
  // useSearchParams needs a Suspense boundary for the static build.
  return (
    <Suspense fallback={null}>
      <MonthClosing />
    </Suspense>
  );
}
