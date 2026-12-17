"use client";

import { Suspense, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { CalendarCheck, CircleAlert, History, Upload } from "lucide-react";

import { listInvoicesAPI, type DashboardSummary } from "@/lib/api";
import { billingMonthHint, billingMonthLabel, closingHref, resolveBillingMonth } from "@/lib/billing-month";
import { invoiceApiParams, parseInvoiceFilters } from "@/lib/invoice-list";
import { deriveMonthOverview, euroFromCents } from "@/lib/month-steps";
import { previewFor, useDashboardSummary } from "@/lib/use-dashboard-summary";
import { cn } from "@/lib/utils";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { NumberPanel, type NumberPanelItem } from "@/components/ui/number-panel";
import { PageHeader } from "@/components/ui/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import { MonthSwitcher } from "@/components/dashboard/month-switcher";
import { TodoList, TodoListSkeleton } from "@/components/dashboard/todo-list";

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
  const openRzh = s?.rzh?.all.decision_needed ?? 0;
  const overdueRzh = s?.rzh?.all.overdue ?? 0;
  const unmatchedRzh = s?.rzh?.all.unmatched ?? 0;
  // The overdue count covers every open Absetzung, "Nicht zugeordnet" included: name those, so the
  // numbers add up ("1 · dazu 1 nicht zugeordnet · 2 offen seit mehr als 7 Tagen").
  const unmatchedRzhText = unmatchedRzh > 0 ? `dazu ${countFormat.format(unmatchedRzh)} nicht zugeordnet` : null;
  const overdueRzhText =
    overdueRzh > 0
      ? overdueRzh <= openRzh
        ? `davon ${countFormat.format(overdueRzh)} seit mehr als 7 Tagen`
        : `${countFormat.format(overdueRzh)} offen seit mehr als 7 Tagen`
      : null;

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
      // U5: "unbezahlt" for invoices that were never sent was wrong; the count covers all months.
      label: "Versendet, nicht bezahlt",
      value: s ? (s.receivables?.sent_unpaid ?? null) : 0,
      hint: s?.receivables ? (
        <>
          {euroFromCents(s.receivables.sent_unpaid_total_cents)} · alle Monate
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
      label: "Übernommene Einträge",
      value: s ? committed : 0,
      hint: lastImport ? `für ${monthLabel} · Import am ${lastImport}` : `Noch kein Import für ${monthLabel}`,
      isLoading,
    },
    {
      // U2: the same count as the sidebar pill and step 2 (Absetzungen waiting for a decision), all months.
      label: "Absetzungen zu prüfen",
      value: s ? (s.rzh?.all.decision_needed ?? null) : 0,
      href: "/rzh-abgleich#pruefen",
      hintText: ["alle Monate", unmatchedRzhText, overdueRzhText ?? "keine älter als 7 Tage"].filter(Boolean).join(" · "),
      hint: s?.rzh ? (
        <>
          alle Monate · {unmatchedRzhText && <>{unmatchedRzhText} · </>}
          {overdueRzhText ? <Warn>{overdueRzhText}</Warn> : "keine älter als 7 Tage"}
        </>
      ) : null,
      isLoading,
    },
  ];
}

/**
 * Issued, unsent invoices of `month`: the total of the list the "noch nicht versendet" row opens
 * (`/rechnungen?monat=…&status=ausgestellt`), so the row and the list agree (Michael, 17 Dec 2026).
 * Under the summary's key, so every mutation refreshes it with the summary (providers.tsx).
 */
function useIssuedNotSentThisMonth(month: string, enabled: boolean) {
  return useQuery({
    queryKey: ["dashboard-summary", month, "issued-not-sent"],
    queryFn: ({ signal }) => {
      const filters = parseInvoiceFilters(new URLSearchParams({ monat: month, status: "ausgestellt" }));
      return listInvoicesAPI(invoiceApiParams(filters, { page: 1, pageSize: 1 }), signal).then((r) => r.totals.count);
    },
    enabled,
    refetchOnMount: "always",
  });
}

function Dashboard() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const month = resolveBillingMonth(searchParams.get("monat"));
  const preview = previewFor(searchParams.get("zustand"));
  const monthLabel = billingMonthLabel(month);
  const [changedByUser, setChangedByUser] = useState(false);

  const query = useDashboardSummary(month, { fixture: preview, refetchOnMount: "always" });
  const { data, isPending, isError, isPlaceholderData, isFetching, refetch } = query;
  const showError = isError && !isPlaceholderData;
  const unsent = useIssuedNotSentThisMonth(month, !preview);
  // The fixtures have no invoice list: their receivables count stands in for this month's.
  const issuedNotSentThisMonth = preview ? (data?.receivables?.issued_not_sent ?? null) : (unsent.data ?? null);
  const overview = data && !showError ? deriveMonthOverview(data, { issuedNotSentThisMonth }) : null;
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
  const liveMessage = changedByUser && data && !isPlaceholderData && !showError ? `${monthLabel} geladen.` : "";

  return (
    <div className="flex flex-col gap-8" aria-busy={isFetching}>
      <PageHeader
        // U1 and dashboard.md §3.1: the month is the title; no greeting.
        title={`Abrechnung ${monthLabel}`}
        description={
          <>
            {standText && `Stand ${standText} · `}
            {billingMonthHint()}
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
              <Link href={closingHref(month, "import")} className={cn(buttonVariants({ variant: "outline", size: "lg" }), "min-w-48")}>
                <Upload aria-hidden="true" strokeWidth={1.75} />
                Datei importieren
              </Link>
            )}
            {loading && <Skeleton className="h-11 w-44 rounded-lg" />}
            {next && (
              <Link href={next.href} className={buttonVariants({ size: "lg" })}>
                <CalendarCheck aria-hidden="true" strokeWidth={2} />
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
