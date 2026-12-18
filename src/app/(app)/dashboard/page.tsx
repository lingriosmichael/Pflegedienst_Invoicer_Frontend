"use client";

import { Suspense, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { CalendarCheck, CircleAlert } from "lucide-react";

import { listInvoicesAPI, type DashboardSummary } from "@/lib/api";
import { billingMonthLabel, billingMonthOptions, closingHref, resolveBillingMonth } from "@/lib/billing-month";
import { invoiceApiParams, parseInvoiceFilters } from "@/lib/invoice-list";
import { deriveMonthOverview, euroFromCents, openAbsetzungen } from "@/lib/month-steps";
import { previewFor, useDashboardSummary } from "@/lib/use-dashboard-summary";
import { cn } from "@/lib/utils";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { NumberPanel, type NumberPanelItem } from "@/components/ui/number-panel";
import { PageHeader } from "@/components/ui/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import { MonthSwitcher } from "@/components/ui/month-switcher";
import { TodoList, TodoListSkeleton } from "@/components/dashboard/todo-list";
import { UnavailableMonthNote } from "@/components/unavailable-month-note";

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
  // M6: the same count as step 2 (every open Absetzung of the month).
  const rzhOpen = s ? openAbsetzungen(s) : null;
  const rzhScope = rzhOpen?.allMonths ? "alle Monate" : `für ${monthLabel}`;
  const otherMonthsText =
    rzhOpen && rzhOpen.otherMonths > 0 ? `dazu ${countFormat.format(rzhOpen.otherMonths)} aus anderen Monaten` : null;
  // B1: older open Absetzungen still warn here, not only on the RZH-Abgleich page.
  const otherMonthsOverdueText =
    otherMonthsText && rzhOpen && rzhOpen.otherMonthsOverdue > 0
      ? `${countFormat.format(rzhOpen.otherMonthsOverdue)} davon älter als 7 Tage`
      : null;
  const overdueRzhText =
    rzhOpen && rzhOpen.overdue > 0 ? `davon ${countFormat.format(rzhOpen.overdue)} seit mehr als 7 Tagen` : null;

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
      warning: late > 0 ? `${countFormat.format(late)} zurückgehalten` : null,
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
      warning: s?.receivables && overdueReceivables > 0 ? `${countFormat.format(overdueReceivables)} überfällig` : null,
      isLoading,
    },
    {
      label: "Übernommene Einträge",
      value: s ? committed : 0,
      hint: lastImport ? `für ${monthLabel} · Import am ${lastImport}` : `Noch kein Import für ${monthLabel}`,
      isLoading,
    },
    {
      // U2/M6: the same count as step 2: every open Absetzung of the month. B1: other months
      // (what the sidebar pill adds) are named in the hint, with their own 7-day warning.
      label: "Absetzungen offen",
      value: s ? (rzhOpen?.count ?? null) : 0,
      href: `/rzh-abgleich?monat=${month}#pruefen`,
      hintText: [
        rzhScope,
        overdueRzhText,
        otherMonthsText && [otherMonthsText, otherMonthsOverdueText].filter(Boolean).join(", "),
      ]
        .filter(Boolean)
        .join(" · "),
      hint: rzhOpen ? (
        <>
          {rzhScope}
          {overdueRzhText && (
            <>
              {" · "}
              <Warn>{overdueRzhText}</Warn>
            </>
          )}
          {otherMonthsText && (
            <>
              {" · "}
              {otherMonthsText}
              {otherMonthsOverdueText && (
                <>
                  {", "}
                  <Warn>{otherMonthsOverdueText}</Warn>
                </>
              )}
            </>
          )}
        </>
      ) : null,
      warning:
        [
          overdueRzhText,
          rzhOpen && rzhOpen.otherMonthsOverdue > 0 && otherMonthsText
            ? `${countFormat.format(rzhOpen.otherMonthsOverdue)} aus anderen Monaten älter als 7 Tage`
            : null,
        ]
          .filter(Boolean)
          .join(" · ") || null,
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
  const requestedMonth = searchParams.get("monat");
  const month = resolveBillingMonth(requestedMonth);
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
        description={standText ? `Stand ${standText}` : undefined}
        // D4: below sm the switcher and "Monat abschließen" are full width (dashboard.md §2).
        actionsClassName="max-sm:flex-col-reverse max-sm:items-stretch max-sm:[&>*]:w-full"
        actions={
          <>
            <MonthSwitcher
              month={month}
              options={billingMonthOptions()}
              note={(m) => (data?.months_with_import?.includes(m) ? "importiert" : null)}
              onChange={changeMonth}
            />
            {/* One place to upload (Michael, 17 Dec 2026): files are added in step 1 of
                "Monat abschließen", which this button opens at the next open step. */}
            {loading ? (
              <Skeleton className="h-10 w-44 rounded-lg" />
            ) : (
              <Link href={next?.href ?? closingHref(month)} className={buttonVariants()}>
                <CalendarCheck aria-hidden="true" strokeWidth={2} />
                Monat abschließen
              </Link>
            )}
          </>
        }
      />

      <p className="sr-only" aria-live="polite">
        {liveMessage}
      </p>

      <UnavailableMonthNote requested={requestedMonth} shown={month} />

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
