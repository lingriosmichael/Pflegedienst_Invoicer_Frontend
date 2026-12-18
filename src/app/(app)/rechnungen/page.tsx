"use client";

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CircleAlert, FileSpreadsheet, Loader2, MoreHorizontal, ReceiptText, SearchX, Send, TriangleAlert, X } from "lucide-react";

import {
  exportInvoicesCsvAPI,
  listInvoicesAPI,
  listPatientsAPI,
  type InvoiceListRow,
  type MarkInvoicesSentResult,
} from "@/lib/api";
import { closingHref } from "@/lib/billing-month";
import {
  ALL_MONTHS,
  EVENT_TYPE_BY_ART,
  formatCents,
  hasActiveFilter,
  invoiceApiParams,
  invoiceListHref,
  isNumberSearch,
  markSentMessage,
  monthScopeLabel,
  parseInvoiceFilters,
  plural,
  skipReasonLabel,
  skipRowLabel,
  summaryLine,
  type InvoiceFilters,
} from "@/lib/invoice-list";
import type { InvoiceFileKind } from "@/lib/api";
import { toast } from "@/lib/toast";
import { messageOf } from "@/lib/error-text";
import { NARROW_QUERY, useMediaQuery } from "@/lib/use-media-query";
import { cn } from "@/lib/utils";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import { InvoiceFilterBar } from "@/components/invoices/invoice-filters";
import {
  FilesButton,
  FilesOutcomeAlert,
  InvoiceFilesDialog,
  useInvoiceFiles,
} from "@/components/invoices/invoice-files";
import { InvoiceTable, InvoiceTableSkeleton } from "@/components/invoices/invoice-table";
import { MarkPaidDialog } from "@/components/invoices/mark-paid-dialog";
import { MarkSentDialog } from "@/components/invoices/mark-sent-dialog";
import { ServicesDialog, type ServicesDialogTarget } from "@/components/invoices/services-dialog";
import { StornoDialog } from "@/components/invoices/storno-dialog";
import { useCorrectionFlow } from "@/components/invoices/correction-flow";
import { UnavailableMonthNote } from "@/components/unavailable-month-note";

/** Most ids one bulk request takes (backend MAX_BULK_IDS). */
const MAX_SELECTION = 500;

function InvoiceList() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();
  const filters = useMemo(() => parseInvoiceFilters(searchParams), [searchParams]);
  const apiParams = useMemo(() => invoiceApiParams(filters), [filters]);
  const scope = monthScopeLabel(filters.month);

  // Selection survives paging, not a filter change (the rows behind it would be hidden).
  const filterKey = invoiceApiParams(filters, { page: null }).toString();
  const [selection, setSelection] = useState<{ key: string; rows: Map<string, InvoiceListRow> }>({ key: "", rows: new Map() });
  const selected = selection.key === filterKey ? selection.rows : new Map<string, InvoiceListRow>();
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [dialogRows, setDialogRows] = useState<InvoiceListRow[] | null>(null);
  // m9: after "Als versendet markieren" the selection bar (and its button) is gone: focus the list.
  const bulkSendRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLElement>(null);
  const [paidRow, setPaidRow] = useState<InvoiceListRow | null>(null);
  const [editing, setEditing] = useState<ServicesDialogTarget | null>(null);
  const [cancelRow, setCancelRow] = useState<InvoiceListRow | null>(null);
  const [result, setResult] = useState<MarkInvoicesSentResult | null>(null);
  // X4: a page action's problem stays on the page (inline), not in a toast.
  const [notice, setNotice] = useState<{ tone: "warning" | "error"; text: string } | null>(null);

  const query = useQuery({
    queryKey: ["invoices", apiParams.toString()],
    queryFn: ({ signal }) => listInvoicesAPI(apiParams, signal),
    placeholderData: keepPreviousData,
    staleTime: 15_000,
  });
  const { data, isPending, isError, isPlaceholderData, isFetching, refetch } = query;
  const rows = data?.rows ?? [];
  const totals = data?.totals;

  const setFilters = useCallback(
    (patch: Partial<InvoiceFilters>) => {
      const next = { ...filters, ...patch, page: patch.page ?? 1 };
      router.replace(invoiceListHref(next), { scroll: false });
      setResult(null);
      setNotice(null);
    },
    [filters, router]
  );

  // A page past the end (the last rows were marked, or an old ?seite= link): go to the last page.
  const pastLastPage = !!data && !isPlaceholderData && data.page > data.pages;
  useEffect(() => {
    if (pastLastPage && data) {
      router.replace(invoiceListHref({ ...filters, page: data.pages }), { scroll: false });
    }
  }, [pastLastPage, data, filters, router]);

  // The chip needs a name: from the rows, else from the patient list.
  const nameFromRows = filters.patientId
    ? rows.find((row) => String(row.patient_id) === filters.patientId)?.patient_name ?? null
    : null;
  const patientsQuery = useQuery({
    // Same key and shape as the Patienten page, which shares this cache.
    queryKey: ["patients"],
    queryFn: () => listPatientsAPI().then((d) => d.patients || []),
    enabled: !!filters.patientId && !nameFromRows && !!data,
    staleTime: 5 * 60_000,
  });
  const patientName =
    nameFromRows ??
    (filters.patientId
      ? patientsQuery.data?.find((p) => String(p.id) === filters.patientId)?.name ??
        (patientsQuery.isFetched ? "unbekannt" : null)
      : null);

  // An exact invoice number: that row is highlighted and scrolled into view.
  const exactNumber = data?.number_search && isNumberSearch(filters.q) ? Number(filters.q.replace(/\s+/g, "")) : null;
  const highlightId = exactNumber !== null ? rows.find((row) => row.invoice_number === exactNumber)?.billing_detail_id ?? null : null;

  const updateSelection = (update: (rows: Map<string, InvoiceListRow>) => void) => {
    const next = new Map(selected);
    update(next);
    setSelection({ key: filterKey, rows: next });
  };

  const selectAllFiltered = useMutation({
    mutationFn: () => listInvoicesAPI(invoiceApiParams(filters, { page: 1, pageSize: MAX_SELECTION })),
    onMutate: () => setNotice(null),
    onSuccess: (response) => {
      setSelection({ key: filterKey, rows: new Map(response.rows.map((row) => [row.billing_detail_id, row])) });
      if (response.totals.count > MAX_SELECTION) {
        setNotice({
          tone: "warning",
          text: `Es wurden die ersten ${MAX_SELECTION} Rechnungen ausgewählt. Mehr gehen nicht auf einmal; bitte grenzen Sie den Filter ein.`,
        });
      }
    },
    onError: (e) => setNotice({ tone: "error", text: messageOf(e, "Die Rechnungen konnten nicht ausgewählt werden. Bitte versuchen Sie es erneut.") }),
  });

  const exportCsv = useMutation({
    mutationFn: () => exportInvoicesCsvAPI(invoiceApiParams(filters, { page: null })),
    onMutate: () => setNotice(null),
    onSuccess: (fileName) => toast.success(`Liste exportiert: ${fileName}`),
    onError: (e) => setNotice({ tone: "error", text: messageOf(e, "Die Liste konnte nicht exportiert werden. Bitte versuchen Sie es erneut.") }),
  });

  const files = useInvoiceFiles();

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ["invoices"] });
    void queryClient.invalidateQueries({ queryKey: ["dashboard-summary"] });
  };

  const correction = useCorrectionFlow({ onChanged: refresh });

  const onMarked = (outcome: MarkInvoicesSentResult) => {
    const done = new Set(outcome.updated.map((u) => u.billing_detail_id));
    updateSelection((rows) => {
      for (const id of done) rows.delete(id);
    });
    if (outcome.skipped.length === 0) {
      toast.success(markSentMessage(outcome.updated.length, []));
      setResult(null);
    } else {
      setResult(outcome);
    }
    refresh();
  };

  const toggleExpanded = (id: string, open?: boolean) =>
    setExpanded((previous) => {
      const next = new Set(previous);
      if (open ?? !next.has(id)) next.add(id);
      else next.delete(id);
      return next;
    });

  const resetFilters = () => {
    setFilters({ status: null, art: null, q: "", patientId: null, onlyInvoices: true });
  };

  // Fresh status and amount for selected rows on this page (a refresh may have changed them).
  const rowsById = new Map(rows.map((row) => [row.billing_detail_id, row]));
  const selectedRows = [...selected.values()].map((row) => rowsById.get(row.billing_detail_id) ?? row);
  const selectedSum = selectedRows.reduce((sum, row) => sum + row.amount_cents, 0);
  const allOnPageSelected = rows.length > 0 && rows.every((row) => selected.has(row.billing_detail_id));
  const filteredCount = totals?.count ?? 0;
  const showError = isError && !data;
  // Rows but none on this page: the effect above moves to the last page.
  const loading = (isPending && !data) || (rows.length === 0 && (totals?.count ?? 0) > 0);
  const listScope = data?.number_search ? "Rechnungsnummer, alle Monate" : scope;
  const narrow = useMediaQuery(NARROW_QUERY);

  // ZIP and Sammeldruck take the selected rows only (spec flow 5); "Alle n gefilterten auswählen" takes every row.
  const openFiles = (kind: InvoiceFileKind) =>
    files.open({
      kind,
      source: { billing_detail_ids: selectedRows.map((row) => row.billing_detail_id) },
      scope: `Auswahl: ${plural(selectedRows.length, "Rechnung", "Rechnungen")}`,
      rows: selectedRows.map((row) => ({ billing_detail_id: row.billing_detail_id, status: row.status })),
    });

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Rechnungen"
        actions={
          narrow ? (
            // V7: below sm the export sits in "⋯", so the list starts on the first screen.
            <DropdownMenu>
              <DropdownMenuTrigger render={<Button variant="outline" size="icon" aria-label="Weitere Aktionen" title="Weitere Aktionen" />}>
                {exportCsv.isPending ? (
                  <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden="true" />
                ) : (
                  <MoreHorizontal strokeWidth={1.75} aria-hidden="true" />
                )}
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-auto min-w-56">
                <DropdownMenuItem disabled={exportCsv.isPending || !data || filteredCount === 0} onClick={() => exportCsv.mutate()}>
                  <FileSpreadsheet strokeWidth={1.75} aria-hidden="true" />
                  Liste exportieren (CSV)
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          ) : (
            <Button
              variant="outline"
              onClick={() => exportCsv.mutate()}
              disabled={exportCsv.isPending || !data || filteredCount === 0}
            >
              {exportCsv.isPending ? (
                <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden="true" />
              ) : (
                <FileSpreadsheet strokeWidth={1.75} aria-hidden="true" />
              )}
              Liste exportieren (CSV)
            </Button>
          )
        }
        // The title and "⋯" share one row on a phone.
        className="max-sm:[&>div]:flex-row max-sm:[&>div]:items-center max-sm:[&>div]:justify-between"
      />

      {filters.month !== ALL_MONTHS && <UnavailableMonthNote requested={searchParams.get("monat")} shown={filters.month} />}

      <InvoiceFilterBar
        filters={filters}
        totals={totals}
        patientName={patientName}
        onChange={setFilters}
        numberSearch={!!data?.number_search}
      />

      {result && (
        <Alert variant="warning" role="status" className="pr-12">
          <TriangleAlert aria-hidden="true" />
          <AlertTitle>
            {markSentMessage(
              result.updated.length,
              result.skipped.map((s) => s.reason)
            )}
          </AlertTitle>
          <AlertDescription>
            <ul className="mt-1 flex flex-col gap-0.5">
              {result.skipped.map((skip) => (
                <li key={skip.billing_detail_id} className="tabular-nums">
                  {skipRowLabel(skip)}: {skipReasonLabel(skip.reason)}
                </li>
              ))}
            </ul>
          </AlertDescription>
          <Button
            variant="ghost"
            size="icon-sm"
            className="absolute top-2 right-2"
            aria-label="Hinweis schließen"
            onClick={() => setResult(null)}
          >
            <X strokeWidth={1.75} aria-hidden="true" />
          </Button>
        </Alert>
      )}

      {notice && (
        <Alert variant={notice.tone === "error" ? "destructive" : "warning"} role={notice.tone === "error" ? "alert" : "status"} className="pr-12">
          {notice.tone === "error" ? <CircleAlert aria-hidden="true" /> : <TriangleAlert aria-hidden="true" />}
          <AlertDescription>{notice.text}</AlertDescription>
          <Button
            variant="ghost"
            size="icon-sm"
            className="absolute top-2 right-2"
            aria-label="Hinweis schließen"
            onClick={() => setNotice(null)}
          >
            <X strokeWidth={1.75} aria-hidden="true" />
          </Button>
        </Alert>
      )}

      {correction.element}

      {(["zip", "pdf"] as const).map((kind) => {
        const outcome = files.outcomes[kind];
        return outcome ? (
          <FilesOutcomeAlert key={kind} outcome={outcome} onDismiss={() => files.dismissOutcome(kind)} onRetry={files.retry} />
        ) : null;
      })}

      {showError ? (
        <Alert variant="destructive" role="alert">
          <CircleAlert aria-hidden="true" />
          <AlertTitle>Die Rechnungen für {scope} konnten nicht geladen werden.</AlertTitle>
          <AlertDescription className="flex flex-col items-start gap-3">
            <span>Bitte versuchen Sie es erneut.</span>
            <Button variant="outline" onClick={() => refetch()} disabled={isFetching}>
              {isFetching && <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden="true" />}
              Erneut versuchen
            </Button>
          </AlertDescription>
        </Alert>
      ) : (
        <section
          ref={listRef}
          tabIndex={-1}
          aria-label="Rechnungsliste"
          aria-busy={isFetching}
          // overflow-clip (not hidden): rounded corners without a scroll box, so the table header can stick (V2).
          className="panel overflow-clip outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background"
        >
          {/* V6: the bulk bar takes the summary line's place (same height), so the table does not jump. */}
          {selectedRows.length > 0 ? (
            <div className="flex min-h-14 flex-wrap items-center gap-x-4 gap-y-2 border-b border-primary-border bg-primary-soft px-4 py-2">
              <p className="text-label font-medium text-primary tabular-nums" aria-live="polite">
                {plural(selectedRows.length, "Rechnung", "Rechnungen")} ausgewählt · {formatCents(selectedSum)}
              </p>
              {allOnPageSelected && filteredCount > selectedRows.length && (
                <Button
                  variant="link"
                  size="sm"
                  className="h-auto px-0"
                  onClick={() => selectAllFiltered.mutate()}
                  disabled={selectAllFiltered.isPending}
                >
                  {selectAllFiltered.isPending && <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden="true" />}
                  Alle {filteredCount.toLocaleString("de-DE")} gefilterten auswählen
                </Button>
              )}
              <div className="ml-auto flex flex-wrap items-center gap-2">
                <Button variant="ghost" size="sm" onClick={() => setSelection({ key: filterKey, rows: new Map() })}>
                  Auswahl aufheben
                </Button>
                {(["zip", "pdf"] as const).map((kind) => (
                  <FilesButton
                    key={kind}
                    kind={kind}
                    size="sm"
                    job={files.jobs[kind]}
                    onClick={() => openFiles(kind)}
                  />
                ))}
                <Button ref={bulkSendRef} size="sm" onClick={() => setDialogRows(selectedRows)}>
                  <Send strokeWidth={1.75} aria-hidden="true" />
                  Als versendet markieren
                </Button>
              </div>
            </div>
          ) : (
            <div className="flex min-h-14 flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-border-default px-4 py-3">
              {loading || !totals ? (
                <Skeleton className="h-5 w-80 max-w-full" />
              ) : (
                <p className="text-body font-medium text-text-primary tabular-nums" aria-live="polite">
                  {data?.number_search
                    ? // A number search ignores the status chip (N4), so the breakdown shows.
                      summaryLine({ scope: listScope, totals, statusFiltered: false })
                    : summaryLine({ scope, totals, statusFiltered: !!filters.status })}
                </p>
              )}
              {isFetching && !loading && (
                <span className="flex items-center gap-1.5 text-label text-text-secondary">
                  <Loader2 className="size-3.5 animate-spin motion-reduce:animate-none" aria-hidden="true" />
                  Wird aktualisiert …
                </span>
              )}
            </div>
          )}

          {loading ? (
            <InvoiceTableSkeleton />
          ) : (totals?.count ?? 0) === 0 ? (
            hasActiveFilter(filters) ? (
              <EmptyState
                variant="inline"
                icon={SearchX}
                title="Keine Rechnungen mit diesem Filter."
                action={
                  <Button variant="outline" onClick={resetFilters}>
                    Filter zurücksetzen
                  </Button>
                }
              />
            ) : filters.month === ALL_MONTHS ? (
              <EmptyState variant="inline" icon={ReceiptText} title="Es wurden noch keine Rechnungen ausgestellt." />
            ) : (
              <EmptyState
                variant="inline"
                icon={ReceiptText}
                title={`Für ${scope} wurden noch keine Rechnungen ausgestellt.`}
                action={
                  <Link href={closingHref(filters.month)} className={buttonVariants({ variant: "outline" })}>
                    Monat abschließen
                  </Link>
                }
              />
            )
          ) : (
            <div className={cn("transition-opacity duration-150 motion-reduce:transition-none", isPlaceholderData && "opacity-60")}>
              <InvoiceTable
                rows={rows}
                showMonth={filters.month === ALL_MONTHS || !!data?.number_search}
                selected={new Set(selected.keys())}
                expanded={expanded}
                highlightId={highlightId}
                onToggleRow={(row, checked) =>
                  updateSelection((map) => {
                    if (checked) map.set(row.billing_detail_id, row);
                    else map.delete(row.billing_detail_id);
                  })
                }
                onTogglePage={(checked) =>
                  updateSelection((map) => {
                    for (const row of rows) {
                      if (checked) map.set(row.billing_detail_id, row);
                      else map.delete(row.billing_detail_id);
                    }
                  })
                }
                onToggleExpanded={toggleExpanded}
                onMarkSent={(row) => setDialogRows([row])}
                onMarkPaid={setPaidRow}
                onEditLines={(row) =>
                  setEditing({
                    billingDetailId: row.billing_detail_id,
                    patientName: row.patient_name ?? "",
                    eventType: EVENT_TYPE_BY_ART[row.art] ?? "",
                    periodStart: row.period_start,
                    periodEnd: row.period_end,
                    servicePacketAmount: row.service_packet_cents / 100,
                  })
                }
                onCancel={setCancelRow}
                onCorrect={correction.start}
                onIssueCorrection={correction.issue}
                correctionPendingId={correction.pendingId}
                onSaved={refresh}
                onError={(text) => setNotice({ tone: "error", text })}
              />
            </div>
          )}

          {data && data.pages > 1 && (
            <nav
              aria-label="Seiten"
              className="flex flex-wrap items-center justify-between gap-3 border-t border-border-default px-4 py-3"
            >
              <p className="text-label text-text-secondary tabular-nums">
                Seite {data.page} von {data.pages} · {data.page_size} pro Seite
              </p>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={data.page <= 1 || isFetching}
                  onClick={() => setFilters({ page: data.page - 1 })}
                >
                  Vorherige Seite
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={data.page >= data.pages || isFetching}
                  onClick={() => setFilters({ page: data.page + 1 })}
                >
                  Nächste Seite
                </Button>
              </div>
            </nav>
          )}
        </section>
      )}

      <ServicesDialog
        target={editing}
        onOpenChange={(open) => !open && setEditing(null)}
        onSaved={refresh}
        outdatedHint="Erstellen Sie es in der Zeile mit „PDF neu erstellen“ neu; die Nummer bleibt."
      />
      <StornoDialog
        row={cancelRow}
        onOpenChange={(open) => !open && setCancelRow(null)}
        onChanged={refresh}
        onCorrect={(row) => {
          setCancelRow(null);
          correction.start(row);
        }}
      />
      <MarkPaidDialog row={paidRow} onOpenChange={(open) => !open && setPaidRow(null)} onDone={refresh} />
      <InvoiceFilesDialog
        request={files.request}
        onOpenChange={(open) => !open && files.close()}
        onConfirm={files.confirm}
      />
      <p className="sr-only" aria-live="polite">
        {files.announcement}
      </p>
      <MarkSentDialog
        rows={dialogRows}
        onOpenChange={(open) => !open && setDialogRows(null)}
        onDone={onMarked}
        finalFocus={() => (bulkSendRef.current?.isConnected ? bulkSendRef.current : listRef.current)}
      />
    </div>
  );
}

export default function InvoicesPage() {
  // useSearchParams needs a Suspense boundary for the static build.
  return (
    <Suspense fallback={null}>
      <InvoiceList />
    </Suspense>
  );
}
