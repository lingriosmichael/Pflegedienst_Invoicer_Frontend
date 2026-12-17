"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  ArrowRight,
  BadgeCheck,
  Ban,
  ChevronDown,
  Download,
  Eye,
  FilePlus,
  FileText,
  Loader2,
  MoreHorizontal,
  PencilLine,
  RefreshCw,
  Send,
} from "lucide-react";

import {
  createStornoPdfAPI,
  downloadStornoPdfAPI,
  openBillingPdfAPI,
  openStornoPdfAPI,
  regenerateBillingPdfAPI,
  viewBillingPdfAPI,
  type InvoiceListRow,
} from "@/lib/api";
import { closingHref } from "@/lib/billing-month";
import { formatBillingMonth, formatDate } from "@/lib/format";
import { nachberechnungBadge, nachberechnungHint } from "@/lib/late-blocks";
import {
  ART_LABELS,
  EVENT_TYPE_BY_ART,
  billingStatusOf,
  canMarkPaid,
  formatCents,
  rowPdfAction,
  sendBlocker,
} from "@/lib/invoice-list";
import {
  canCreateCorrection,
  isCorrectionDraft,
  isStornoDocument,
  relationCaption,
  correctionNumbers,
  stornoAction,
  stornoBlockText,
} from "@/lib/storno";
import { refreshSavedLines } from "@/lib/services-edit";
import { toast } from "@/lib/toast";
import { messageOf } from "@/lib/error-text";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { IconButton } from "@/components/ui/icon-button";
import { Skeleton } from "@/components/ui/skeleton";
import { BILLING_STATUS, StatusBadge, type StatusDefinition } from "@/components/ui/status-badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ExpandedRow } from "./expanded-row";

/** Rechnungsstatus label and tone (glossary §5.1). One map: status-badge.tsx. */
const STATUS: Record<InvoiceListRow["status"], StatusDefinition> = {
  draft: BILLING_STATUS.invoice_needed,
  issued: BILLING_STATUS.issued,
  issue_failed: BILLING_STATUS.issue_failed,
  sent: BILLING_STATUS.sent,
  overdue: { label: "Zahlung überfällig", tone: "warning" },
  paid: BILLING_STATUS.paid,
  covered_insurance: BILLING_STATUS.covered_insurance,
  not_needed: BILLING_STATUS.not_needed,
  awaiting_reconciliation: BILLING_STATUS.awaiting_reconciliation,
  cancelled: BILLING_STATUS.storniert,
  storno: { label: "Stornorechnung", tone: "neutral" },
  no_status: BILLING_STATUS[""],
};

/** A soft hyphen lets the long word break in a narrow table ("Entlastungs-leistung"). */
function artLabel(art: InvoiceListRow["art"]): string {
  return (ART_LABELS[art] ?? art).replace("Entlastungsleistung", "Entlastungs\u00adleistung");
}

function rowLabel(row: InvoiceListRow): string {
  if (isStornoDocument(row)) return `Stornorechnung ${row.invoice_number ?? ""}`.trim();
  return row.invoice_number ? `Rechnung ${row.invoice_number}` : `Entwurf für ${row.patient_name ?? "unbekannten Patienten"}`;
}

export function InvoiceTableSkeleton() {
  return (
    <div className="flex flex-col gap-2 p-4" role="status" aria-label="Rechnungen werden geladen">
      {Array.from({ length: 8 }).map((_, i) => (
        <Skeleton key={i} className="h-10 w-full" />
      ))}
    </div>
  );
}

export function InvoiceTable({
  rows,
  showMonth,
  selected,
  expanded,
  highlightId,
  onToggleRow,
  onTogglePage,
  onToggleExpanded,
  onMarkSent,
  onMarkPaid,
  onEditLines,
  onCancel,
  onCorrect,
  onIssueCorrection,
  correctionPendingId,
  onSaved,
  onError,
}: {
  rows: InvoiceListRow[];
  /** "Alle Monate" or a number search: the Abrechnungsmonat gets its own column. */
  showMonth: boolean;
  selected: ReadonlySet<string>;
  expanded: ReadonlySet<string>;
  /** The row an exact number search found ("jumps to that row"). */
  highlightId: string | null;
  onToggleRow: (row: InvoiceListRow, checked: boolean) => void;
  onTogglePage: (checked: boolean) => void;
  onToggleExpanded: (id: string, open?: boolean) => void;
  onMarkSent: (row: InvoiceListRow) => void;
  /** "Als bezahlt markieren" for one sent invoice (asks first). */
  onMarkPaid: (row: InvoiceListRow) => void;
  /** "Leistungen bearbeiten": the shared dialog (spec step 3, reused here). */
  onEditLines: (row: InvoiceListRow) => void;
  /** "Stornieren": the reason dialog. */
  onCancel: (row: InvoiceListRow) => void;
  /** "Korrigierte Rechnung ausstellen" on a cancelled invoice. */
  onCorrect: (row: InvoiceListRow) => void;
  /** Issue a korrigierte Rechnung that is still a draft (asks first). */
  onIssueCorrection: (row: InvoiceListRow) => void;
  /** The cancelled invoice whose korrigierte Rechnung is being created. */
  correctionPendingId: string | null;
  onSaved: () => void;
  /** A row action failed: the page shows the text above the table (X4: errors inline, not as toasts). */
  onError: (text: string) => void;
}) {
  const selectedOnPage = rows.filter((row) => selected.has(row.billing_detail_id)).length;
  const allOnPage = rows.length > 0 && selectedOnPage === rows.length;
  const columns = showMonth ? 13 : 12;
  const corrected = correctionNumbers(rows);

  return (
    // Inner scroll area so the header can stay in view (spec: sticky header).
    <Table containerClassName="@container max-h-[calc(100dvh-12rem)] overflow-auto" className="border-separate border-spacing-0">
      <TableHeader className="sticky top-0 z-10 [&_th]:border-b [&_th]:border-border-default [&_th]:bg-surface-subtle">
        <TableRow className="border-0">
          <TableHead className="w-10 pr-0 pl-4">
            <Checkbox
              checked={allOnPage}
              indeterminate={selectedOnPage > 0 && !allOnPage}
              onCheckedChange={(checked) => onTogglePage(checked === true)}
              aria-label="Alle Rechnungen dieser Seite auswählen"
            />
          </TableHead>
          <TableHead className="w-8 pr-0 pl-1">
            <span className="sr-only">Leistungen</span>
          </TableHead>
          <TableHead className="px-2" title="Rechnungsnummer">
            Nr.
          </TableHead>
          <TableHead className="px-2">Patient</TableHead>
          <TableHead className="px-2">Art</TableHead>
          {showMonth && <TableHead className="px-2">Monat</TableHead>}
          <TableHead className="px-2 whitespace-normal">Leistungs­zeitraum</TableHead>
          <TableHead className="px-2 text-right" title="Rechnungsbetrag, wie auf dem PDF">
            Betrag
          </TableHead>
          <TableHead className="px-2">Status</TableHead>
          <TableHead className="px-2 text-right">Ausgestellt</TableHead>
          <TableHead className="px-2 text-right">Versendet</TableHead>
          <TableHead className="px-2 text-right">Bezahlt</TableHead>
          <TableHead className="pr-3 pl-2 text-right">
            <span className="sr-only">Aktionen</span>
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((row) => (
          <InvoiceRow
            key={row.billing_detail_id}
            row={row}
            correctedBy={corrected.get(row.billing_detail_id) ?? null}
            columns={columns}
            showMonth={showMonth}
            checked={selected.has(row.billing_detail_id)}
            open={expanded.has(row.billing_detail_id)}
            highlighted={highlightId === row.billing_detail_id}
            onToggle={(checked) => onToggleRow(row, checked)}
            onToggleOpen={(open) => onToggleExpanded(row.billing_detail_id, open)}
            onMarkSent={() => onMarkSent(row)}
            onMarkPaid={() => onMarkPaid(row)}
            onEditLines={() => onEditLines(row)}
            onCancel={() => onCancel(row)}
            onCorrect={() => onCorrect(row)}
            onIssueCorrection={() => onIssueCorrection(row)}
            correctionPending={correctionPendingId === row.billing_detail_id}
            onSaved={onSaved}
            onError={onError}
          />
        ))}
      </TableBody>
    </Table>
  );
}

function InvoiceRow({
  row,
  correctedBy,
  columns,
  showMonth,
  checked,
  open,
  highlighted,
  onToggle,
  onToggleOpen,
  onMarkSent,
  onMarkPaid,
  onEditLines,
  onCancel,
  onCorrect,
  onIssueCorrection,
  correctionPending,
  onSaved,
  onError,
}: {
  row: InvoiceListRow;
  /** m12: the number of the korrigierte Rechnung that replaced this cancelled invoice (same page). */
  correctedBy: number | null;
  columns: number;
  showMonth: boolean;
  checked: boolean;
  open: boolean;
  highlighted: boolean;
  onToggle: (checked: boolean) => void;
  onToggleOpen: (open?: boolean) => void;
  onMarkSent: () => void;
  onMarkPaid: () => void;
  onEditLines: () => void;
  onCancel: () => void;
  onCorrect: () => void;
  onIssueCorrection: () => void;
  correctionPending: boolean;
  onSaved: () => void;
  onError: (text: string) => void;
}) {
  const queryClient = useQueryClient();
  const reduceMotion = useReducedMotion();
  const rowRef = useRef<HTMLTableRowElement>(null);
  const [scrollOnOpen, setScrollOnOpen] = useState(false);
  const panelId = `leistungen-${row.billing_detail_id}`;
  const label = rowLabel(row);
  const status = STATUS[row.status] ?? BILLING_STATUS[""];
  const outdated = row.pdf_state === "outdated" && !row.locked;
  const canMarkSent = sendBlocker(row) === null;
  const pdfAction = rowPdfAction(row);
  const issueHref = closingHref(row.list_month, "ausstellen");
  // Sent and paid invoices (V7) and the Leistungspaket have nothing to edit: show their lines instead.
  const editable = !row.locked && row.art !== "leistungspaket";
  // Storno (backend PR 14). A Stornorechnung has no lines of its own and no "Versendet".
  const stornoDocument = isStornoDocument(row);
  const cancelled = row.status === "cancelled";
  const storno = stornoAction(row);
  const stornoHint = storno === "blocked" ? stornoBlockText(row.storno_block, row.storno?.invoice_number) : null;
  const correctable = canCreateCorrection(row);
  const correctionDraft = isCorrectionDraft(row);
  const caption = relationCaption(row, correctedBy);

  useEffect(() => {
    if (!highlighted) return;
    rowRef.current?.scrollIntoView({ block: "center", behavior: reduceMotion ? "auto" : "smooth" });
  }, [highlighted, reduceMotion]);

  const download = useMutation({
    mutationFn: () =>
      stornoDocument
        ? downloadStornoPdfAPI(row.billing_detail_id, row.invoice_number)
        : viewBillingPdfAPI(row.billing_detail_id, row.invoice_number),
    onSuccess: () => toast.success(`${label} heruntergeladen.`),
    onError: (e) => onError(`${label}: ${messageOf(e, "Das PDF konnte nicht heruntergeladen werden. Bitte versuchen Sie es erneut.")}`),
  });

  const view = useMutation({
    mutationFn: (target: Window | null) =>
      stornoDocument
        ? openStornoPdfAPI(row.billing_detail_id, target, row.invoice_number)
        : openBillingPdfAPI(row.billing_detail_id, target, row.invoice_number),
    onSuccess: (how) => {
      if (how === "downloaded") toast.success(`${label} heruntergeladen.`);
    },
    onError: (e) => onError(`${label}: ${messageOf(e, "Das PDF konnte nicht geöffnet werden. Bitte versuchen Sie es erneut.")}`),
  });

  // V6, spec flow 7: the number stays, only the PDF is created again with the current lines.
  // fe10 N7: the same call issues a failed row again; its number stays too.
  const regenerate = useMutation({
    mutationFn: () => regenerateBillingPdfAPI(row.billing_detail_id),
    onSuccess: () => {
      toast.success(
        pdfAction === "retry_issue" ? `${label} ausgestellt. Die Nummer bleibt.` : `PDF für ${label} neu erstellt. Die Nummer bleibt.`
      );
      refreshSavedLines(queryClient, row.billing_detail_id);
      onSaved();
    },
    onError: (e) => onError(`${label}: ${messageOf(e, "Das PDF konnte nicht erstellt werden. Bitte versuchen Sie es erneut.")}`),
  });
  // A Stornorechnung whose PDF failed: create it from its frozen snapshot (never replaces one).
  const stornoPdf = useMutation({
    mutationFn: () => createStornoPdfAPI(row.billing_detail_id),
    onSuccess: () => {
      toast.success(`PDF für ${label} erstellt.`);
      onSaved();
    },
    onError: (e) => onError(`${label}: ${messageOf(e, "Das PDF konnte nicht erstellt werden. Bitte versuchen Sie es erneut.")}`),
  });
  const stornoPdfMissing = stornoDocument && !row.pdf_available;

  const regenerateLabel =
    pdfAction === "retry_issue" ? "Erneut ausstellen (Nummer bleibt)" : `PDF neu erstellen (Nummer ${row.invoice_number} bleibt)`;
  const regenerates = pdfAction === "regenerate" || pdfAction === "retry_issue";

  const pdfHint = row.pdf_available
    ? null
    : stornoDocument
      ? "Für diese Stornorechnung gibt es noch kein PDF."
      : row.pdf_state === "outdated"
      ? "Das PDF zeigt noch die alten Beträge."
      : row.invoice_number
        ? "Für diese Rechnung gibt es kein PDF."
        : "Entwürfe haben noch kein PDF. Sie werden in „Monat abschließen“ ausgestellt.";

  const cellBg = highlighted ? "bg-primary-soft/60" : checked ? "bg-surface-selected" : undefined;

  return (
    <>
      <TableRow
        ref={rowRef}
        data-state={checked ? "selected" : undefined}
        aria-current={highlighted ? "true" : undefined}
        className={cn("border-0 hover:bg-surface-hover [&>td]:border-b [&>td]:border-border-subtle", cellBg)}
      >
        <TableCell className="w-10 pr-0 pl-4">
          <Checkbox checked={checked} onCheckedChange={(value) => onToggle(value === true)} aria-label={`${label} auswählen`} />
        </TableCell>
        <TableCell className="w-8 pr-0 pl-1">
          {!stornoDocument && (
          <Button
            variant="ghost"
            size="icon-sm"
            aria-expanded={open}
            aria-controls={open ? panelId : undefined}
            aria-label={`Leistungen von ${label} ${open ? "ausblenden" : "anzeigen"}`}
            onClick={() => onToggleOpen()}
          >
            <ChevronDown
              className={cn(
                "size-4 text-text-secondary transition-transform duration-150 motion-reduce:transition-none",
                open && "rotate-180"
              )}
              strokeWidth={1.75}
              aria-hidden="true"
            />
          </Button>
          )}
        </TableCell>
        <TableCell className="px-2 font-medium text-text-primary tabular-nums">
          {row.invoice_number ?? <span className="text-text-muted">–</span>}
        </TableCell>
        {/* Patient, Art and Leistungszeitraum wrap only when the table would not fit otherwise. */}
        <TableCell className="min-w-28 px-2 font-medium whitespace-normal text-text-primary">{row.patient_name ?? "–"}</TableCell>
        <TableCell className="px-2 whitespace-normal text-text-secondary">{artLabel(row.art)}</TableCell>
        {showMonth && <TableCell className="px-2 tabular-nums">{formatBillingMonth(row.list_month)}</TableCell>}
        <TableCell className="px-2 whitespace-normal tabular-nums">
          {row.period_start || row.period_end ? (
            <>
              <span className="whitespace-nowrap">{formatDate(row.period_start)} –</span>{" "}
              <span className="whitespace-nowrap">{formatDate(row.period_end)}</span>
            </>
          ) : (
            "–"
          )}
        </TableCell>
        <TableCell
          className={cn(
            "px-2 text-right font-semibold text-text-primary tabular-nums",
            // Cancelled: still listed with its amount, which the Stornorechnung below nets out.
            cancelled && "font-normal text-text-muted line-through"
          )}
          title={row.service_packet_cents > 0 ? `inkl. ${formatCents(row.service_packet_cents)} Leistungspaket` : undefined}
        >
          {cancelled && <span className="sr-only">storniert: </span>}
          {formatCents(row.amount_cents)}
          {row.service_packet_cents > 0 && (
            <span className="sr-only"> inkl. {formatCents(row.service_packet_cents)} Leistungspaket</span>
          )}
        </TableCell>
        <TableCell className="px-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <StatusBadge status={status} icon={row.status === "issue_failed"} />
            {outdated && (
              // V6: lines changed after the PDF was created.
              <StatusBadge tone="warning" icon title="Das PDF zeigt noch die alten Beträge.">
                PDF veraltet
              </StatusBadge>
            )}
            {stornoPdfMissing && (
              <StatusBadge tone="warning" icon title="Für diese Stornorechnung gibt es noch kein PDF.">
                PDF fehlt
              </StatusBadge>
            )}
            {row.nachberechnung && (
              <StatusBadge tone="neutral" title={nachberechnungHint(row.nachberechnung)}>
                {nachberechnungBadge(row.nachberechnung)}
              </StatusBadge>
            )}
          </div>
          {caption && <p className="mt-0.5 max-w-32 text-caption whitespace-normal text-text-secondary tabular-nums">{caption}</p>}
        </TableCell>
        <TableCell className="px-2 text-right tabular-nums">{formatDate(row.issued_at)}</TableCell>
        <TableCell className="px-2 text-right tabular-nums">{formatDate(row.sent_at)}</TableCell>
        <TableCell className="px-2 text-right tabular-nums">{formatDate(row.paid_at)}</TableCell>
        <TableCell className="pr-3 pl-2">
          <div className="flex items-center justify-end gap-0.5">
            {stornoPdfMissing ? (
              <IconButton
                label="PDF erstellen"
                variant="ghost"
                size="icon-sm"
                className="text-warning-foreground"
                aria-disabled={stornoPdf.isPending}
                onClick={() => !stornoPdf.isPending && stornoPdf.mutate()}
              >
                {stornoPdf.isPending ? (
                  <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden="true" />
                ) : (
                  <FileText strokeWidth={1.75} aria-hidden="true" />
                )}
              </IconButton>
            ) : regenerates ? (
              // The fix sits where the download would be: one click, the number stays.
              <IconButton
                label={regenerateLabel}
                variant="ghost"
                size="icon-sm"
                className="text-warning-foreground"
                aria-disabled={regenerate.isPending}
                onClick={() => !regenerate.isPending && regenerate.mutate()}
              >
                {regenerate.isPending ? (
                  <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden="true" />
                ) : (
                  <RefreshCw strokeWidth={1.75} aria-hidden="true" />
                )}
              </IconButton>
            ) : (
              <IconButton
                label={pdfHint ?? "PDF herunterladen"}
                variant="ghost"
                size="icon-sm"
                // Disabled buttons get no tooltip; keep it focusable and refuse the click instead.
                aria-disabled={!row.pdf_available || download.isPending}
                className={cn(!row.pdf_available && "cursor-not-allowed opacity-40 hover:bg-transparent")}
                onClick={() => row.pdf_available && !download.isPending && download.mutate()}
              >
                {download.isPending ? (
                  <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden="true" />
                ) : (
                  <Download strokeWidth={1.75} aria-hidden="true" />
                )}
              </IconButton>
            )}
            <DropdownMenu>
              <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" aria-label={`Weitere Aktionen für ${label}`} />}>
                <MoreHorizontal strokeWidth={1.75} aria-hidden="true" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-auto min-w-52">
                {regenerates && (
                  <DropdownMenuItem disabled={regenerate.isPending} onClick={() => regenerate.mutate()}>
                    <RefreshCw strokeWidth={1.75} aria-hidden="true" />
                    {regenerateLabel}
                  </DropdownMenuItem>
                )}
                {stornoPdfMissing && (
                  <DropdownMenuItem disabled={stornoPdf.isPending} onClick={() => stornoPdf.mutate()}>
                    <FileText strokeWidth={1.75} aria-hidden="true" />
                    PDF erstellen
                  </DropdownMenuItem>
                )}
                {correctionDraft && (
                  // A korrigierte Rechnung is issued here, behind its own confirmation (next number, PDF).
                  <DropdownMenuItem onClick={onIssueCorrection}>
                    <ArrowRight strokeWidth={1.75} aria-hidden="true" />
                    Korrigierte Rechnung ausstellen
                  </DropdownMenuItem>
                )}
                {pdfAction === "issue_in_closing" && !correctionDraft && (
                  // Issuing gives a permanent number: only in step 4, behind its confirmation (spec A4, A10).
                  <DropdownMenuItem render={<Link href={issueHref} />}>
                    <ArrowRight strokeWidth={1.75} aria-hidden="true" />
                    In „Monat abschließen“ ausstellen
                  </DropdownMenuItem>
                )}
                <DropdownMenuItem
                  disabled={!row.pdf_available}
                  onClick={() => {
                    // Opened on the click itself, so the browser does not block it as a pop-up.
                    const target = window.open("", "_blank");
                    view.mutate(target);
                  }}
                >
                  <Eye strokeWidth={1.75} aria-hidden="true" />
                  PDF ansehen
                </DropdownMenuItem>
                {!stornoDocument && (
                <DropdownMenuItem
                  onClick={() => {
                    if (editable) {
                      onEditLines();
                    } else if (open) {
                      document.getElementById(panelId)?.scrollIntoView({ block: "nearest", behavior: reduceMotion ? "auto" : "smooth" });
                    } else {
                      setScrollOnOpen(true);
                      onToggleOpen(true);
                    }
                  }}
                >
                  <PencilLine strokeWidth={1.75} aria-hidden="true" />
                  {editable ? "Leistungen bearbeiten" : "Leistungen ansehen"}
                </DropdownMenuItem>
                )}
                {stornoDocument || cancelled ? null : canMarkPaid(row) ? (
                  <>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem onClick={onMarkPaid}>
                      <BadgeCheck strokeWidth={1.75} aria-hidden="true" />
                      Als bezahlt markieren
                    </DropdownMenuItem>
                  </>
                ) : (
                  <DropdownMenuItem disabled={!canMarkSent} onClick={onMarkSent}>
                    <Send strokeWidth={1.75} aria-hidden="true" />
                    Als versendet markieren
                  </DropdownMenuItem>
                )}
                {correctable && (
                  <>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem disabled={correctionPending} onClick={onCorrect}>
                      {correctionPending ? (
                        <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden="true" />
                      ) : (
                        <FilePlus strokeWidth={1.75} aria-hidden="true" />
                      )}
                      Korrigierte Rechnung ausstellen
                    </DropdownMenuItem>
                  </>
                )}
                {storno !== "hidden" && (
                  <>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      variant="destructive"
                      disabled={storno !== "allowed"}
                      onClick={onCancel}
                      className="items-start"
                    >
                      <Ban strokeWidth={1.75} aria-hidden="true" className="mt-0.5" />
                      <span className="flex flex-col">
                        Stornieren
                        {/* A disabled menu item shows no tooltip: the reason is written under it. */}
                        {stornoHint && <span className="max-w-64 text-caption whitespace-normal text-text-secondary">{stornoHint}</span>}
                      </span>
                    </DropdownMenuItem>
                  </>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </TableCell>
      </TableRow>

      {/* The panel row exists only while open (fe10 N11), so 100 rows stay 100 rows for screen readers. */}
      <AnimatePresence initial={false}>
        {open && (
          <TableRow key="lines" className="border-0">
            <TableCell colSpan={columns} className="h-auto p-0">
              <motion.div
                id={panelId}
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: "auto", opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                transition={{ duration: reduceMotion ? 0 : 0.2, ease: "easeOut" }}
                onAnimationComplete={() => {
                  // "Leistungen ansehen" from the menu: bring the opened lines into view.
                  if (!scrollOnOpen) return;
                  setScrollOnOpen(false);
                  document.getElementById(panelId)?.scrollIntoView({ block: "nearest", behavior: reduceMotion ? "auto" : "smooth" });
                }}
                // Sized to the visible width, so its buttons stay in view if the table scrolls sideways.
                className="sticky left-0 w-[100cqw] overflow-hidden border-b border-border-subtle"
              >
                <ExpandedRow
                  billingDetail={{
                    billing_detail_id: row.billing_detail_id,
                    event_type: EVENT_TYPE_BY_ART[row.art] ?? "",
                    billing_status: billingStatusOf(row.status),
                    invoice_number: row.invoice_number,
                    patient_pays: row.amount_cents / 100,
                    service_packet_amount: row.service_packet_cents / 100,
                    pdf_state: row.pdf_state,
                    locked: row.locked,
                  }}
                  onSaved={onSaved}
                  onEdit={editable ? onEditLines : undefined}
                  issueHref={row.status === "draft" && !correctionDraft ? issueHref : undefined}
                  storno={{
                    action: storno,
                    hint: stornoHint,
                    onCancel,
                    cancelledBy: cancelled ? (row.storno?.invoice_number ?? row.related_invoice_number ?? null) : null,
                    cancelledOn: cancelled ? (row.storno?.storno_date ?? null) : null,
                    correctionId: cancelled ? (row.correction_billing_detail_id ?? null) : null,
                    onCorrect: correctable ? onCorrect : undefined,
                    correctionPending,
                    onIssueCorrection: correctionDraft ? onIssueCorrection : undefined,
                  }}
                />
              </motion.div>
            </TableCell>
          </TableRow>
        )}
      </AnimatePresence>
    </>
  );
}
