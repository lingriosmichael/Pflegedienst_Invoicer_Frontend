"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { CircleAlert, CircleCheck, Download, FileText, Info, Loader2, RotateCcw, TriangleAlert } from "lucide-react";

import {
  issueAllSgbxiInvoicesAPI,
  regenerateBillingPdfAPI,
  viewBillingPdfAPI,
  type DashboardSummary,
} from "@/lib/api";
import { billingMonthLabel } from "@/lib/billing-month";
import {
  applyRetry,
  countAndTotal,
  euroFromCents,
  failedRowsFromDrafts,
  issueButtonLabel,
  issueConfirmTitle,
  issueMessage,
  issueRetryNote,
  issueScope,
  lateBlocksNote,
  monthDoneLines,
  nextRun,
  plural,
  resultRows,
  runThenRefresh,
  splitDrafts,
  withNachberechnung,
  type IssueRun,
  type ResultRow,
} from "@/lib/month-issue";
import { nachberechnungBadge, nachberechnungHint } from "@/lib/late-blocks";
import { packetBlockFromError, type PacketBlock } from "@/lib/service-packet";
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
import { ServicePacketBlockAlert } from "@/components/invoices/service-packet-block-alert";
import type { MonthDrafts } from "@/components/monatsabschluss/use-month-drafts";

/** "Rechnungen ansehen": the invoice list for this month (spec Feature 2). */
export function invoiceListHref(month: string): string {
  return `/rechnungen?monat=${month}`;
}

/**
 * Step 4 "Rechnungen ausstellen" (spec Feature 1, step 4): count and total
 * above the button, a confirm dialog (A4), one run without a second click,
 * the result list that stays on the page (A5) with failed rows and "Erneut
 * ausstellen" (numbers stay), the Leistungspaket block inline (A8) and the
 * "erledigt" state (A6, D5).
 */
export function IssueStep({
  month,
  summary,
  drafts,
  monthDone,
  onBusyChange,
  onChanged,
}: {
  month: string;
  summary: DashboardSummary;
  drafts: MonthDrafts;
  monthDone: boolean;
  onBusyChange: (busy: boolean) => void;
  /** After a run or a retry: refresh the drafts and the month's state. */
  onChanged: () => Promise<unknown>;
}) {
  const monthLabel = billingMonthLabel(month);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [issuing, setIssuing] = useState(false);
  const [run, setRun] = useState<{ month: string; run: IssueRun } | null>(null);
  const [runBlock, setRunBlock] = useState<{ month: string; block: PacketBlock } | null>(null);
  const [runError, setRunError] = useState<string | null>(null);
  /** Rows a parallel run (another window) issued first: the backend skipped them (review PR 9, nit 3). */
  const [skipped, setSkipped] = useState<{ month: string; count: number } | null>(null);
  const [retrying, setRetrying] = useState<Set<string>>(new Set());
  const [retryFailedIds, setRetryFailedIds] = useState<Set<string>>(new Set());
  const [downloading, setDownloading] = useState<string | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);

  const candidates = drafts.data?.candidates ?? [];
  const { fresh } = splitDrafts(candidates);
  // What issue-all renders: new drafts and failed issues (Nit 1, A4).
  const scope = issueScope(candidates);
  const retryNote = issueRetryNote(scope.retried);
  const alreadyIssued = summary.invoices?.issued ?? 0;
  const lateBlocks = drafts.data?.late_block_conflicts?.length ?? 0;
  const released = summary.invoices?.entlastung_confirmed_ready ?? 0;
  const thisRun = run?.month === month ? run.run : null;
  const block = (runBlock?.month === month ? runBlock.block : null) ?? drafts.packetBlock;
  // This visit's run, else the failed issues the drafts list knows (after a reload).
  const rows = thisRun ? thisRun.rows : failedRowsFromDrafts(candidates);
  const openFailures = rows.filter((row) => row.state === "failed");
  const anyRetrying = retrying.size > 0;

  const setBusy = (busy: boolean) => {
    setIssuing(busy);
    onBusyChange(busy);
  };

  const issueAll = async () => {
    setConfirmOpen(false);
    setRunError(null);
    setRunBlock(null);
    setSkipped(null);
    // The drafts this run issues: their Nachberechnung marker for the result rows.
    const runCandidates = candidates;
    // Busy until the lists are refreshed: no second confirm against the old drafts (Nit 2).
    await runThenRefresh(
      setBusy,
      async () => {
        try {
          const result = await issueAllSgbxiInvoicesAPI(month);
          const issued = result.issued?.length ?? result.generated ?? 0;
          const failed = result.failed_rows?.length ?? result.failed ?? 0;
          const latest: IssueRun = { rows: withNachberechnung(resultRows(result), runCandidates), issued, failed };
          setRun((current) => ({ month, run: nextRun(current?.month === month ? current.run : null, latest) }));
          if (issued > 0 || failed > 0) setRetryFailedIds(new Set());
          if ((result.skipped ?? 0) > 0) setSkipped({ month, count: result.skipped ?? 0 });
          if (failed === 0) toast.success(issueMessage(issued, 0));
        } catch (error) {
          const packet = packetBlockFromError(error);
          if (packet) setRunBlock({ month, block: packet });
          else
            setRunError(
              "Die Rechnungen konnten nicht ausgestellt werden. Bitte versuchen Sie es erneut. Bereits vergebene Rechnungsnummern bleiben erhalten."
            );
        }
      },
      onChanged
    );
  };

  const retry = async (row: ResultRow, rowsAtStart: ResultRow[]) => {
    const id = row.billing_detail_id;
    setRetrying((current) => new Set(current).add(id));
    let ok = false;
    let invoiceNumber: number | null = row.invoice_number;
    try {
      const result = await regenerateBillingPdfAPI(id);
      ok = true;
      invoiceNumber = result.invoice_number ?? invoiceNumber;
    } catch (error) {
      ok = false;
      // The Leistungspaket check also runs on a retry: name the patients, as for the run (review PR 9, nit 7).
      const packet = packetBlockFromError(error);
      if (packet) setRunBlock({ month, block: packet });
    }
    // Functional update: "Alle … erneut ausstellen" runs several retries in a row.
    setRun((current) => {
      const base = current?.month === month ? current.run.rows : rowsAtStart;
      const nextRows = applyRetry(base, id, ok ? { ok: true, invoiceNumber } : { ok: false });
      const issued = nextRows.filter((r) => r.state === "issued").length;
      return { month, run: { rows: nextRows, issued, failed: nextRows.length - issued } };
    });
    setRetryFailedIds((current) => {
      const next = new Set(current);
      if (ok) next.delete(id);
      else next.add(id);
      return next;
    });
    setRetrying((current) => {
      const next = new Set(current);
      next.delete(id);
      return next;
    });
    return ok;
  };

  const retryAll = async () => {
    onBusyChange(true);
    let succeeded = 0;
    // One after the other: each keeps its number; the backend renders one PDF per call.
    for (const row of openFailures) if (await retry(row, rows)) succeeded += 1;
    onBusyChange(false);
    if (succeeded > 0) toast.success(`${plural(succeeded, "Rechnung", "Rechnungen")} ausgestellt.`);
    await onChanged();
  };

  const retryOne = async (row: ResultRow) => {
    onBusyChange(true);
    const ok = await retry(row, rows);
    onBusyChange(false);
    if (ok) toast.success(row.invoice_number ? `Rechnung ${row.invoice_number} ausgestellt.` : "Rechnung ausgestellt.");
    await onChanged();
  };

  const download = async (row: ResultRow) => {
    setDownloading(row.billing_detail_id);
    setDownloadError(null);
    try {
      await viewBillingPdfAPI(row.billing_detail_id, row.invoice_number);
      toast.success(row.invoice_number ? `Rechnung ${row.invoice_number} heruntergeladen.` : "Rechnung heruntergeladen.");
    } catch {
      // X4: next to the result list, not in a toast.
      setDownloadError(
        `${row.invoice_number ? `Rechnung ${row.invoice_number}: ` : ""}Das PDF konnte nicht heruntergeladen werden. Bitte versuchen Sie es erneut.`
      );
    } finally {
      setDownloading(null);
    }
  };

  // Nothing left to issue: say what was issued (also when step 1 still needs attention).
  const done = fresh.length === 0 && openFailures.length === 0 && (alreadyIssued > 0 || monthDone);
  const doneLines = monthDoneLines(summary);
  const message = thisRun && (thisRun.issued > 0 || thisRun.failed > 0) ? issueMessage(thisRun.issued, thisRun.failed) : null;

  return (
    <div className="flex flex-col gap-4">
      {block && (
        <ServicePacketBlockAlert block={block} month={month} action="stellen Sie die Rechnungen danach aus" />
      )}
      {runError && (
        <Alert variant="destructive" role="alert">
          <CircleAlert aria-hidden="true" />
          <AlertDescription>{runError}</AlertDescription>
        </Alert>
      )}

      {skipped?.month === month && (
        <Alert role="status">
          <Info aria-hidden="true" />
          <AlertDescription>
            {skipped.count === 1
              ? "1 Rechnung war schon ausgestellt, zum Beispiel in einem anderen Fenster. Sie wurde nicht noch einmal ausgestellt."
              : `${plural(skipped.count, "Rechnung", "Rechnungen")} waren schon ausgestellt, zum Beispiel in einem anderen Fenster. Sie wurden nicht noch einmal ausgestellt.`}
          </AlertDescription>
        </Alert>
      )}

      {/* Live region: the run's outcome, announced once. */}
      <div role="status" aria-live="polite" className={cn(!message && "sr-only")}>
        {message && (
          <Alert variant={thisRun && thisRun.failed > 0 ? "destructive" : "success"}>
            {thisRun && thisRun.failed > 0 ? <CircleAlert aria-hidden="true" /> : <CircleCheck aria-hidden="true" />}
            <AlertDescription>{message}</AlertDescription>
          </Alert>
        )}
      </div>

      {rows.length > 0 && (
        <ResultTable
          rows={rows}
          retrying={retrying}
          retryFailedIds={retryFailedIds}
          downloading={downloading}
          disabled={issuing}
          onRetry={retryOne}
          onDownload={download}
        />
      )}
      {downloadError && (
        <Alert variant="destructive" role="alert">
          <CircleAlert aria-hidden="true" />
          <AlertDescription>{downloadError}</AlertDescription>
        </Alert>
      )}
      {openFailures.length > 1 && (
        <Button variant="outline" className="w-fit" onClick={retryAll} disabled={issuing || anyRetrying}>
          {anyRetrying ? <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> : <RotateCcw strokeWidth={1.75} aria-hidden="true" />}
          Alle fehlgeschlagenen erneut ausstellen
        </Button>
      )}
      {retryFailedIds.size > 0 && (
        <p className="max-w-prose text-label text-text-secondary">
          Wenn eine Rechnung weiterhin nicht ausgestellt wird, wenden Sie sich an die Systembetreuung. Die
          Rechnungsnummer bleibt erhalten.
        </p>
      )}

      {drafts.isError ? (
        <Alert variant="destructive">
          <CircleAlert aria-hidden="true" />
          <AlertDescription className="flex flex-col items-start gap-3">
            <span>Die Rechnungsentwürfe für {monthLabel} konnten nicht geladen werden. Bitte versuchen Sie es erneut.</span>
            <Button variant="outline" className="text-text-primary" onClick={() => drafts.refetch()}>
              Erneut versuchen
            </Button>
          </AlertDescription>
        </Alert>
      ) : drafts.isPending ? (
        <div className="flex flex-col gap-3" role="status" aria-label="Rechnungsentwürfe werden geladen">
          <Skeleton className="h-5 w-56" />
          <Skeleton className="h-9 w-60" />
        </div>
      ) : fresh.length > 0 ? (
        // M3: what will be issued on the left, the step's primary on the right.
        <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
          <div className="flex flex-col gap-1">
            <p className="text-body text-text-primary">
              <span className="font-semibold tabular-nums">{countAndTotal(scope.count, scope.cents)}</span>
              {alreadyIssued > 0 && (
                <span className="text-text-secondary"> · {plural(alreadyIssued, "Rechnung", "Rechnungen")} schon ausgestellt</span>
              )}
            </p>
            {lateBlocks > 0 && (
              <p className="text-label text-text-secondary">
                {lateBlocksNote(lateBlocks)}{" "}
                <a href="#korrigieren" className="font-medium text-primary underline-offset-4 hover:underline">
                  In Schritt 3 entscheiden
                </a>
              </p>
            )}
            {drafts.packetBlock && !issuing && (
              <p className="text-label text-text-secondary">Erst wenn die Angaben zum Leistungspaket vollständig sind, können Sie ausstellen.</p>
            )}
          </div>
          {/* G2: while step 3 still has blocks to decide, that card is the next step; this stays outline. */}
          <Button
            variant={lateBlocks > 0 ? "outline" : "default"}
            className="sm:ml-auto"
            onClick={() => setConfirmOpen(true)}
            disabled={issuing || anyRetrying || !!drafts.packetBlock}
          >
            {issuing ? <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> : <FileText strokeWidth={1.75} aria-hidden="true" />}
            {issuing ? "Rechnungen werden ausgestellt …" : issueButtonLabel(scope.count, alreadyIssued)}
          </Button>
        </div>
      ) : done && !monthDone ? (
        <div className="flex flex-col items-start gap-3">
          <p className="flex items-center gap-2 text-body text-text-primary">
            <CircleCheck className="size-4 text-green" strokeWidth={1.75} aria-hidden="true" />
            <span className="tabular-nums">{doneLines.detail}</span>
          </p>
          {alreadyIssued > 0 && (
            <Link href={invoiceListHref(month)} className={cn(buttonVariants({ variant: "outline" }), "w-fit")}>
              Rechnungen ansehen
            </Link>
          )}
        </div>
      ) : done ? null : rows.length === 0 ? (
        <p className="text-body text-text-secondary">Für {monthLabel} gibt es keine Rechnungsentwürfe zum Ausstellen.</p>
      ) : null}

      {released > 0 && (
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-label text-text-secondary">
          <Info className="size-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
          {released === 1
            ? "1 Entlastungsrechnung ist im RZH-Abgleich freigegeben."
            : `${released} Entlastungsrechnungen sind im RZH-Abgleich freigegeben.`}
          <Link href={`/rzh-abgleich?monat=${month}#freigegeben`} className="font-medium text-primary underline-offset-4 hover:underline">
            Im RZH-Abgleich ausstellen
          </Link>
        </p>
      )}

      <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <AlertDialogContent initialFocus={cancelRef}>
          <AlertDialogHeader>
            {/* X1: the title leads, the irreversible note is a warning, the numbers sit in a panel. */}
            <AlertDialogTitle className="text-section">{issueConfirmTitle(scope.count, alreadyIssued)}</AlertDialogTitle>
            <AlertDialogDescription className="flex items-center gap-2 font-medium text-warning-foreground">
              <TriangleAlert className="size-4 shrink-0" strokeWidth={2} aria-hidden="true" />
              Das lässt sich nicht rückgängig machen.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <dl className="grid grid-cols-2 rounded-lg border border-border-default bg-surface-subtle tabular-nums">
            <div className="px-4 py-3">
              <dt className="text-label text-text-secondary">{monthLabel}</dt>
              <dd className="text-section font-semibold text-text-primary">{scope.count === 1 ? "1 Rechnung" : `${scope.count} Rechnungen`}</dd>
            </div>
            <div className="border-l border-border-default px-4 py-3 text-right">
              <dt className="text-label text-text-secondary">Summe</dt>
              <dd className="text-section font-semibold text-text-primary">{euroFromCents(scope.cents)}</dd>
            </div>
          </dl>
          {retryNote && <p className="text-label text-text-secondary">{retryNote}</p>}
          <AlertDialogFooter>
            <AlertDialogCancel ref={cancelRef}>Abbrechen</AlertDialogCancel>
            <Button onClick={issueAll} disabled={issuing}>
              Rechnungen ausstellen
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function ResultTable({
  rows,
  retrying,
  retryFailedIds,
  downloading,
  disabled,
  onRetry,
  onDownload,
}: {
  rows: ResultRow[];
  retrying: Set<string>;
  retryFailedIds: Set<string>;
  downloading: string | null;
  disabled: boolean;
  onRetry: (row: ResultRow) => void;
  onDownload: (row: ResultRow) => void;
}) {
  const cents = rows.reduce((sum, row) => sum + row.amount_cents, 0);
  return (
    <Table flush aria-label="Ausgestellte Rechnungen">
      <TableHeader>
        <TableRow>
          <TableHead className="w-24">Nr.</TableHead>
          <TableHead>Patient</TableHead>
          <TableHead className="text-right">Rechnungsbetrag</TableHead>
          <TableHead className="text-right">PDF</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((row) => {
          const failed = row.state === "failed";
          const busy = retrying.has(row.billing_detail_id);
          return (
            <TableRow key={row.billing_detail_id} className={cn(failed && "bg-red-soft/60 hover:bg-red-soft")}>
              {/* Invoice numbers: plain digits, never through NumberFormat (glossary §7). */}
              <TableCell className="tabular-nums text-text-primary">{row.invoice_number ?? "–"}</TableCell>
              <TableCell className="whitespace-normal">
                <span className="block font-medium text-text-primary">{row.patient_name}</span>
                {row.nachberechnung && (
                  <StatusBadge tone="neutral" className="mt-1" title={nachberechnungHint(row.nachberechnung)}>
                    {nachberechnungBadge(row.nachberechnung)}
                  </StatusBadge>
                )}
                {failed && (
                  <span className="block text-label text-danger-foreground">
                    Ausstellung fehlgeschlagen
                    {retryFailedIds.has(row.billing_detail_id) ? " · erneut nicht geklappt" : ""}
                  </span>
                )}
              </TableCell>
              <TableCell className="text-right tabular-nums">{euroFromCents(row.amount_cents)}</TableCell>
              <TableCell className="text-right">
                {failed ? (
                  <Button variant="outline" size="sm" onClick={() => onRetry(row)} disabled={disabled || busy}>
                    {busy ? <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> : <RotateCcw strokeWidth={1.75} aria-hidden="true" />}
                    Erneut ausstellen
                    <span className="sr-only">: {row.patient_name}</span>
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
      <TableFooter>
        <TableRow>
          <TableCell colSpan={2} className="font-semibold text-text-primary">Summe</TableCell>
          <TableCell className="text-right font-semibold whitespace-nowrap tabular-nums text-text-primary">
            {countAndTotal(rows.length, cents)}
          </TableCell>
          <TableCell />
        </TableRow>
      </TableFooter>
    </Table>
  );
}
