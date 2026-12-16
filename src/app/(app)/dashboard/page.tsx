"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { CircleAlert, FileText, History, Plus, ShieldCheck, Upload, type LucideIcon } from "lucide-react";

import type { DashboardSummary } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { billingMonthLabel, resolveBillingMonth } from "@/lib/billing-month";
import { deriveMonthOverview, euroFromCents, type StepKey } from "@/lib/month-steps";
import { previewFor, useDashboardSummary } from "@/lib/use-dashboard-summary";
import { cn } from "@/lib/utils";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { NumberPanel, type NumberPanelItem } from "@/components/ui/number-panel";
import { PageHeader } from "@/components/ui/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import { MonthSwitcher } from "@/components/dashboard/month-switcher";
import { TodoList, TodoListSkeleton } from "@/components/dashboard/todo-list";
import { WorkAreas } from "@/components/dashboard/work-areas";

const NEXT_ICONS: Record<StepKey, LucideIcon> = {
  import: Upload,
  rzh: ShieldCheck,
  corrections: FileText,
  issue: Plus,
};

const countFormat = new Intl.NumberFormat("de-DE");
const timestampFormat = new Intl.DateTimeFormat("de-DE", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Europe/Berlin",
});
const dateFormat = new Intl.DateTimeFormat("de-DE", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "Europe/Berlin" });

function shortDate(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const parsed = new Date(iso);
  return Number.isNaN(parsed.getTime()) ? null : dateFormat.format(parsed);
}

function stand(iso: string): string | null {
  const parsed = new Date(iso);
  return Number.isNaN(parsed.getTime()) ? null : `${timestampFormat.format(parsed)} Uhr`;
}

function Warn({ children }: { children: React.ReactNode }) {
  return <span className="font-medium text-warning-foreground">{children}</span>;
}

/** The four key figures (mockup: one panel, four columns). `null` = not available. */
function keyFigures(summary: DashboardSummary | undefined, month: string, isLoading: boolean): NumberPanelItem[] {
  const monthLabel = billingMonthLabel(month);
  const s = summary;
  const committed = s?.import
    ? Object.values(s.import.modes).reduce((sum, m) => sum + (m.committed || 0), 0)
    : null;
  const lastImport = shortDate(s?.import?.last_import_at);
  const late = s?.corrections?.late_blocks_held_back ?? 0;
  const overdueReceivables = s?.receivables?.overdue ?? 0;
  const overdueRzh = s?.rzh?.all.overdue ?? 0;

  return [
    {
      label: "Rechnungsentwürfe",
      value: s ? (s.corrections?.drafts ?? null) : 0,
      hint:
        late > 0 ? (
          <>
            {monthLabel} · <Warn>{countFormat.format(late)} zurückgehalten</Warn>
          </>
        ) : (
          `für ${monthLabel}`
        ),
      isLoading,
    },
    {
      label: "Unbezahlte Rechnungen",
      value: s ? (s.receivables?.sent_unpaid ?? null) : 0,
      hint: s?.receivables ? (
        <>
          {euroFromCents(s.receivables.sent_unpaid_total_cents)}
          {overdueReceivables > 0 && (
            <>
              {" · "}
              <Warn>{countFormat.format(overdueReceivables)} überfällig</Warn>
            </>
          )}
        </>
      ) : null,
      isLoading,
    },
    {
      label: "Importierte Abschnitte",
      value: s ? committed : 0,
      hint: lastImport ? `Letzter Import: ${lastImport}` : "Noch kein Import",
      isLoading,
    },
    {
      label: "Absetzungen offen",
      value: s ? (s.rzh?.all.open ?? null) : 0,
      href: "/rzh-abgleich#pruefen",
      hintText: overdueRzh > 0 ? `davon ${countFormat.format(overdueRzh)} seit mehr als 7 Tagen` : "keine älter als 7 Tage",
      hint: s?.rzh ? (
        overdueRzh > 0 ? <Warn>davon {countFormat.format(overdueRzh)} seit mehr als 7 Tagen</Warn> : "keine älter als 7 Tage"
      ) : null,
      isLoading,
    },
  ];
}

function Dashboard() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { displayName } = useAuth();
  const month = resolveBillingMonth(searchParams.get("monat"));
  const preview = previewFor(searchParams.get("zustand"));
  const monthLabel = billingMonthLabel(month);
  const [changedByUser, setChangedByUser] = useState(false);

  const query = useDashboardSummary(month, { fixture: preview, refetchOnMount: "always" });
  const { data, isPending, isError, isPlaceholderData, isFetching, refetch } = query;
  const showError = isError && !isPlaceholderData;
  const overview = data && !showError ? deriveMonthOverview(data) : null;
  const loading = isPending && !data;

  const changeMonth = (next: string) => {
    const params = new URLSearchParams(searchParams.toString());
    params.set("monat", next);
    setChangedByUser(true);
    // replace, not push: Back leaves the dashboard instead of stepping through months.
    router.replace(`${pathname}?${params.toString()}`, { scroll: false });
  };

  const standText = data && !isPlaceholderData ? stand(data.generated_at) : null;
  const next = overview?.next ?? null;
  const NextIcon = next ? NEXT_ICONS[next.step] : null;
  const liveMessage = changedByUser && data && !isPlaceholderData && !showError ? `${monthLabel} geladen.` : "";

  return (
    <div className="flex flex-col gap-8" aria-busy={isFetching}>
      <PageHeader
        title={displayName ? `Willkommen zurück, ${displayName}` : "Willkommen zurück"}
        description={
          <>
            Abrechnung {monthLabel}
            {standText && <span className="text-text-secondary"> · Stand {standText}</span>}
          </>
        }
        actions={
          <>
            <MonthSwitcher month={month} monthsWithImport={data?.months_with_import ?? undefined} onChange={changeMonth} />
            {/* Fixed width, and a second import path when the import is the next step, so
                nothing in the header moves when the summary arrives. */}
            {next?.step === "import" ? (
              <Link href="/previous-imports" className={cn(buttonVariants({ variant: "outline", size: "lg" }), "min-w-48")}>
                <History aria-hidden="true" strokeWidth={1.75} />
                Importierte Dateien
              </Link>
            ) : (
              <Link href={`/abrechnungen/neu/upload?monat=${month}`} className={cn(buttonVariants({ variant: "outline", size: "lg" }), "min-w-48")}>
                <Upload aria-hidden="true" strokeWidth={1.75} />
                Datei importieren
              </Link>
            )}
            {loading && <Skeleton className="h-11 w-44 rounded-lg" />}
            {next && NextIcon && (
              <Link href={next.href} className={buttonVariants({ size: "lg" })}>
                <NextIcon aria-hidden="true" strokeWidth={2} />
                {next.label}
              </Link>
            )}
          </>
        }
      />

      <p className="sr-only" aria-live="polite">
        {liveMessage}
      </p>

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
      ) : (
        <div
          className={cn(
            "flex flex-col gap-8 transition-opacity duration-150 motion-reduce:transition-none",
            isPlaceholderData && "opacity-60"
          )}
        >
          <NumberPanel items={keyFigures(data, month, loading)} />

          <section className="flex flex-col gap-3" aria-labelledby="zu-erledigen">
            <h2 id="zu-erledigen" className="text-section font-semibold text-text-primary">
              Zu erledigen
            </h2>
            {overview ? <TodoList rows={overview.rows} /> : <TodoListSkeleton />}
          </section>
        </div>
      )}

      <section className="flex flex-col gap-3" aria-labelledby="arbeitsbereiche">
        <h2 id="arbeitsbereiche" className="text-section font-semibold text-text-primary">
          Arbeitsbereiche
        </h2>
        <WorkAreas />
      </section>
    </div>
  );
}

export default function DashboardPage() {
  // useSearchParams needs a Suspense boundary for the static build.
  return (
    <Suspense fallback={null}>
      <Dashboard />
    </Suspense>
  );
}
