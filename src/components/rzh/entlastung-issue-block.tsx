"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CircleAlert, CircleCheck, Download, FileText, Info, Loader2, RotateCcw } from "lucide-react";

import {
  issueAllEntlastungInvoicesAPI,
  listEntlastungDraftsAPI,
  viewBillingPdfAPI,
  type EntlastungDraft,
} from "@/lib/api";
import { billingMonthLabel } from "@/lib/billing-month";
import {
  confirmTexts,
  draftBadges,
  EMPTY_TEXT,
  failedLabel,
  invoiceListHref,
  loadErrorText,
  mergeRun,
  openDrafts,
  runLines,
  skippedNote,
  type EntlastungResultRow,
  type EntlastungRun,
} from "@/lib/entlastung-issue";
import { formatBillingMonth } from "@/lib/format";
import { countAndTotal, euroFromCents, issueButtonLabel } from "@/lib/month-issue";
import { displayName } from "@/lib/rzh-review";
import { toast } from "@/lib/toast";
import { cn } from "@/lib/utils";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button, buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { StatusBadge } from "@/components/ui/status-badge";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";

export function entlastungDraftsKey(month: string) {
  return ["entlastung-drafts", month] as const;
}

const RELOAD_FAILED = "Die Liste konnte nicht neu geladen werden. Bitte versuchen Sie es erneut.";

const RUN_FAILED =
  "Die Rechnungen konnten nicht ausgestellt werden. Bitte versuchen Sie es erneut. Bereits vergebene Rechnungsnummern bleiben erhalten.";

/**
 * "Rechnungen ausstellen" for the month's released Entlastung Privatanteile
 * (spec rzh-automatic §3 item 4; backend PR 19): list and total, one button,
 * a confirm dialog, the result with number and PDF that stays on the page,
 * "Erneut ausstellen" for a failed row (the number stays). Used in step 2 of
 * "Monat abschließen" and on the RZH-Abgleich page: one way to issue them.
 */
export function EntlastungIssueBlock({
  month,
  onChanged,
}: {
  month: string;
  /** After a run or a retry: refresh what the surrounding screen shows. */
  onChanged?: () => Promise<unknown> | void;
}) {
  const queryClient = useQueryClient();
  const monthLabel = billingMonthLabel(month);
  const draftsQuery = useQuery({
    queryKey: entlastungDraftsKey(month),
    queryFn: () => listEntlastungDraftsAPI(month),
  });

  const [confirmIds, setConfirmIds] = useState<string[] | null>(null);
  const [checking, setChecking] = useState(false);
  const [issuing, setIssuing] = useState(false);
  const [state, setState] = useState<{ month: string; run: EntlastungRun } | null>(null);
  const [runError, setRunError] = useState<string | null>(null);
  const [retrying, setRetrying] = useState<string | null>(null);
  const [downloading, setDownloading] = useState<string | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const resultRef = useRef<HTMLDivElement>(null);

  const run = state?.month === month ? state.run : null;
  const candidates = draftsQuery.data?.candidates ?? [];
  const drafts = openDrafts(candidates, run);
  const draftsCents = drafts.reduce((sum, draft) => sum + draft.amount_cents, 0);
  const busy = issuing || retrying !== null || checking;
  const lines = run ? runLines(run) : [];
  const anyFailed = !!run?.rows.some((row) => row.state === "failed");
  const anyIssued = !!run?.rows.some((row) => row.state === "issued");
  const skipped = run ? skippedNote(run.skipped) : null;
  const confirmRows = confirmIds ? candidates.filter((draft) => confirmIds.includes(draft.billing_detail_id)) : [];
  const confirmCents = confirmRows.reduce((sum, draft) => sum + draft.amount_cents, 0);

  const refresh = async () => {
    void queryClient.invalidateQueries({ queryKey: ["invoices"] });
    void queryClient.invalidateQueries({ queryKey: ["dashboard-summary"] });
    try {
      await Promise.all([draftsQuery.refetch(), onChanged?.()]);
    } catch {
      // The drafts query and the surrounding screen show their own error state.
    }
  };

  // m5: read the list again before the confirm, so it never offers what was issued meanwhile
  // (e.g. after a failed run while the backend was unreachable). The failed rows keep their number.
  const openConfirm = async () => {
    setChecking(true);
    try {
      const result = await draftsQuery.refetch();
      if (!result.data) {
        setRunError(RELOAD_FAILED);
        return;
      }
      setRunError(null);
      const fresh = openDrafts(result.data.candidates ?? [], run);
      if (fresh.length > 0) setConfirmIds(fresh.map((draft) => draft.billing_detail_id));
    } finally {
      setChecking(false);
    }
  };

  const focusResult = () => window.requestAnimationFrame(() => resultRef.current?.focus({ preventScroll: false }));

  const issueAll = async () => {
    // Exactly the rows the dialog listed.
    const ids = confirmRows.map((draft) => draft.billing_detail_id);
    setConfirmIds(null);
    if (ids.length === 0) return;
    setRunError(null);
    setDownloadError(null);
    setIssuing(true);
    try {
      const result = await issueAllEntlastungInvoicesAPI(month, ids);
      setState((current) => ({ month, run: mergeRun(current?.month === month ? current.run : null, result) }));
    } catch {
      setRunError(RUN_FAILED);
    }
    // Busy until the list is read again: no second confirm against the old list.
    await refresh();
    setIssuing(false);
    focusResult();
  };

  const retry = async (row: EntlastungResultRow) => {
    setRetrying(row.billing_detail_id);
    setRunError(null);
    try {
      const result = await issueAllEntlastungInvoicesAPI(month, [row.billing_detail_id]);
      setState((current) => ({ month, run: mergeRun(current?.month === month ? current.run : null, result, { retry: true }) }));
    } catch {
      setState((current) =>
        current?.month === month
          ? {
              month,
              run: {
                ...current.run,
                rows: current.run.rows.map((r) => (r.billing_detail_id === row.billing_detail_id ? { ...r, failedAgain: true } : r)),
              },
            }
          : current
      );
    }
    await refresh();
    setRetrying(null);
    focusResult();
  };

  const download = async (row: EntlastungResultRow) => {
    setDownloading(row.billing_detail_id);
    setDownloadError(null);
    try {
      await viewBillingPdfAPI(row.billing_detail_id, row.invoice_number);
      toast.success(row.invoice_number ? `Rechnung ${row.invoice_number} heruntergeladen.` : "Rechnung heruntergeladen.");
    } catch {
      setDownloadError(
        `${row.invoice_number ? `Rechnung ${row.invoice_number}: ` : ""}Das PDF konnte nicht heruntergeladen werden. Bitte versuchen Sie es erneut.`
      );
    } finally {
      setDownloading(null);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      {/* The run's outcome, announced once; focus moves here after a click. */}
      <div
        ref={resultRef}
        tabIndex={-1}
        role="status"
        aria-live="polite"
        className={cn(
          "outline-none focus-visible:rounded-lg focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-surface",
          lines.length === 0 && !skipped && "sr-only"
        )}
      >
        {lines.length > 0 && (
          <Alert variant={anyFailed ? "destructive" : "success"}>
            {anyFailed ? <CircleAlert aria-hidden="true" /> : <CircleCheck aria-hidden="true" />}
            <AlertDescription className="flex flex-col gap-0.5 text-text-primary">
              {lines.map((line) => (
                <span key={line} className="tabular-nums">{line}</span>
              ))}
            </AlertDescription>
          </Alert>
        )}
        {skipped && (
          <p className={cn("flex items-center gap-2 text-label text-text-secondary", lines.length > 0 && "mt-3")}>
            <Info className="size-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
            {skipped}
          </p>
        )}
      </div>

      {runError && (
        <Alert variant="destructive" role="alert">
          <CircleAlert aria-hidden="true" />
          <AlertDescription>{runError}</AlertDescription>
        </Alert>
      )}

      {run && run.rows.length > 0 && (
        <ResultTable
          rows={run.rows}
          retrying={retrying}
          downloading={downloading}
          disabled={busy}
          onRetry={retry}
          onDownload={download}
        />
      )}
      {downloadError && (
        <Alert variant="destructive" role="alert">
          <CircleAlert aria-hidden="true" />
          <AlertDescription>{downloadError}</AlertDescription>
        </Alert>
      )}
      {anyIssued && (
        <Link href={invoiceListHref(run, month)} className={cn(buttonVariants({ variant: "outline" }), "w-fit")}>
          In der Rechnungsliste ansehen
        </Link>
      )}

      {draftsQuery.isError && !draftsQuery.data ? (
        <Alert variant="destructive">
          <CircleAlert aria-hidden="true" />
          <AlertDescription className="flex flex-col items-start gap-3">
            <span>{loadErrorText(monthLabel)}</span>
            <Button variant="outline" className="text-text-primary" onClick={() => draftsQuery.refetch()} disabled={draftsQuery.isFetching}>
              {draftsQuery.isFetching && <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden="true" />}
              Erneut versuchen
            </Button>
          </AlertDescription>
        </Alert>
      ) : !draftsQuery.data ? (
        <DraftsSkeleton />
      ) : drafts.length > 0 ? (
        <div className="flex flex-col items-start gap-3">
          <DraftTable drafts={drafts} cents={draftsCents} />
          <Button
            onClick={openConfirm}
            disabled={busy || draftsQuery.isFetching}
          >
            {issuing || checking ? (
              <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden="true" />
            ) : (
              <FileText strokeWidth={1.75} aria-hidden="true" />
            )}
            {issuing ? "Rechnungen werden ausgestellt …" : issueButtonLabel(drafts.length, 0)}
          </Button>
        </div>
      ) : !run || run.rows.length === 0 ? (
        <p className="text-body text-text-secondary">{EMPTY_TEXT}</p>
      ) : null}

      <AlertDialog open={confirmIds !== null} onOpenChange={(open) => !open && setConfirmIds(null)}>
        <AlertDialogContent initialFocus={cancelRef}>
          <AlertDialogHeader>
            <AlertDialogTitle>{confirmTexts(confirmRows.length).title}</AlertDialogTitle>
            <AlertDialogDescription>{confirmTexts(confirmRows.length).body}</AlertDialogDescription>
          </AlertDialogHeader>
          <ul className="flex max-h-56 flex-col gap-1 overflow-y-auto text-table text-text-primary" aria-label="Rechnungen">
            {confirmRows.map((draft) => (
              <li key={draft.billing_detail_id} className="flex justify-between gap-4">
                <span className="min-w-0 truncate">
                  {displayName(draft.patient_name)}
                  {draft.invoice_number != null && <span className="text-text-secondary"> · Nr. {draft.invoice_number}</span>}
                </span>
                <span className="shrink-0 tabular-nums">{euroFromCents(draft.amount_cents)}</span>
              </li>
            ))}
          </ul>
          <p className="text-table font-semibold tabular-nums text-text-primary">
            {monthLabel} · {countAndTotal(confirmRows.length, confirmCents)}
          </p>
          <AlertDialogFooter>
            <AlertDialogCancel ref={cancelRef}>Abbrechen</AlertDialogCancel>
            <Button onClick={issueAll} disabled={issuing || confirmRows.length === 0}>
              {issueButtonLabel(confirmRows.length, 0)}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function DraftsSkeleton() {
  return (
    <div className="flex flex-col items-start gap-3" aria-busy="true">
      <span className="sr-only" role="status">Freigegebene Privatanteile werden geladen …</span>
      <div className="table-flush">
        {[0, 1, 2].map((i) => (
          <div key={i} className="flex h-12 items-center gap-4 border-b border-border-subtle pr-[max(1rem,var(--flush-right))] pl-[max(1rem,var(--flush-left))] last:border-0">
            <Skeleton className="h-4 w-40" />
            <Skeleton className="h-4 w-28" />
            <Skeleton className="ml-auto h-4 w-20" />
          </div>
        ))}
      </div>
      <Skeleton className="h-9 w-56" />
    </div>
  );
}

function DraftTable({ drafts, cents }: { drafts: EntlastungDraft[]; cents: number }) {
  return (
    <Table flush aria-label="Freigegebene Privatanteile">
      <TableHeader>
        <TableRow>
          <TableHead>Patient</TableHead>
          <TableHead className="max-sm:hidden">Leistungsmonat</TableHead>
          <TableHead className="text-right">Rechnungsbetrag</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {drafts.map((draft) => {
          const badges = draftBadges(draft);
          return (
            <TableRow key={draft.billing_detail_id}>
              <TableCell className="whitespace-normal">
                <span className="block font-medium text-text-primary">{displayName(draft.patient_name)}</span>
                <span className="block text-label text-text-secondary tabular-nums sm:hidden">
                  {formatBillingMonth(draft.leistungsmonat, "long", "–")}
                </span>
                {badges.length > 0 && (
                  <span className="mt-1 flex flex-wrap gap-1.5">
                    {badges.map((badge) => (
                      <StatusBadge key={badge.label} tone={badge.tone}>
                        {badge.label}
                      </StatusBadge>
                    ))}
                  </span>
                )}
              </TableCell>
              <TableCell className="tabular-nums max-sm:hidden">{formatBillingMonth(draft.leistungsmonat, "long", "–")}</TableCell>
              <TableCell className="text-right tabular-nums">{euroFromCents(draft.amount_cents)}</TableCell>
            </TableRow>
          );
        })}
      </TableBody>
      <TableFooter>
        <TableRow>
          <TableCell colSpan={3} className="text-right font-semibold whitespace-nowrap tabular-nums text-text-primary">
            {countAndTotal(drafts.length, cents)}
          </TableCell>
        </TableRow>
      </TableFooter>
    </Table>
  );
}

function ResultTable({
  rows,
  retrying,
  downloading,
  disabled,
  onRetry,
  onDownload,
}: {
  rows: EntlastungResultRow[];
  retrying: string | null;
  downloading: string | null;
  disabled: boolean;
  onRetry: (row: EntlastungResultRow) => void;
  onDownload: (row: EntlastungResultRow) => void;
}) {
  return (
    <Table flush aria-label="Ausgestellte Rechnungen">
      <TableHeader>
        <TableRow>
          <TableHead className="w-24">Nr.</TableHead>
          <TableHead>Patient</TableHead>
          <TableHead className="max-sm:hidden">Leistungsmonat</TableHead>
          <TableHead className="text-right">Rechnungsbetrag</TableHead>
          <TableHead className="text-right">PDF</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((row) => {
          const failed = row.state === "failed";
          const busy = retrying === row.billing_detail_id;
          return (
            <TableRow key={row.billing_detail_id} className={cn(failed && "bg-red-soft/60 hover:bg-red-soft")}>
              {/* Invoice numbers: plain digits, never through NumberFormat (glossary §7). */}
              <TableCell className="tabular-nums text-text-primary">{row.invoice_number ?? "–"}</TableCell>
              <TableCell className="whitespace-normal">
                <span className="block font-medium text-text-primary">{displayName(row.patient_name)}</span>
                <span className="block text-label text-text-secondary tabular-nums sm:hidden">
                  {formatBillingMonth(row.leistungsmonat, "long", "–")}
                </span>
                {failed && (
                  <span className="block text-label text-danger-foreground">
                    {failedLabel(row.invoice_number)}
                    {row.failedAgain ? " · erneut nicht geklappt" : ""}
                    {row.reason && <span className="block text-text-secondary">{row.reason}</span>}
                  </span>
                )}
              </TableCell>
              <TableCell className="tabular-nums max-sm:hidden">{formatBillingMonth(row.leistungsmonat, "long", "–")}</TableCell>
              <TableCell className="text-right tabular-nums">{euroFromCents(row.amount_cents)}</TableCell>
              <TableCell className="text-right">
                {failed ? (
                  <Button variant="outline" size="sm" onClick={() => onRetry(row)} disabled={disabled}>
                    {busy ? (
                      <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden="true" />
                    ) : (
                      <RotateCcw strokeWidth={1.75} aria-hidden="true" />
                    )}
                    Erneut ausstellen
                    <span className="sr-only">: {displayName(row.patient_name)}</span>
                  </Button>
                ) : (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="text-primary"
                    onClick={() => onDownload(row)}
                    disabled={downloading === row.billing_detail_id}
                  >
                    {downloading === row.billing_detail_id ? (
                      <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden="true" />
                    ) : (
                      <Download strokeWidth={1.75} aria-hidden="true" />
                    )}
                    PDF herunterladen
                    <span className="sr-only">: Rechnung {row.invoice_number}</span>
                  </Button>
                )}
              </TableCell>
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}
