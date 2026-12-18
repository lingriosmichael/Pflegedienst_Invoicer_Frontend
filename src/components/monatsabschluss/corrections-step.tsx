"use client";

import { useState } from "react";
import Link from "next/link";
import { CircleAlert, CircleCheck, Pencil } from "lucide-react";

import type { DashboardSummary, SgbxiInvoiceCandidate } from "@/lib/api";
import { billingMonthLabel } from "@/lib/billing-month";
import { formatEuro, formatPeriod } from "@/lib/format";
import { nachberechnungBadge, nachberechnungHint } from "@/lib/late-blocks";
import { countAndTotal, draftCents, draftsHeadline, totalCents } from "@/lib/month-issue";
import { deriveMonthOverview } from "@/lib/month-steps";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { cn } from "@/lib/utils";
import { Button, buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { StatusBadge } from "@/components/ui/status-badge";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ServicePacketBlockAlert } from "@/components/invoices/service-packet-block-alert";
import { ServicesDialog, type ServicesDialogTarget } from "@/components/invoices/services-dialog";
import { LateBlocks } from "@/components/monatsabschluss/late-blocks";
import type { MonthDrafts } from "@/components/monatsabschluss/use-month-drafts";

/**
 * Step 3 "Leistungen korrigieren" (spec Feature 1, step 3): the drafts are
 * created when the step opens (D3, see useMonthDrafts). The table is the
 * check: Patient · Leistungszeitraum · Rechnungsbetrag · "Leistungen
 * bearbeiten", with the total in the footer (A3). Nachgereichte Leistungen
 * (Nachberechnung or close, backend PR 16) and the Leistungspaket gate (A8)
 * stay inline; neither hides the table.
 */
export function CorrectionsStep({
  month,
  summary,
  drafts,
  onChanged,
  locked = false,
}: {
  month: string;
  summary: DashboardSummary;
  drafts: MonthDrafts;
  /** After a save: refresh the drafts and the month's state. */
  onChanged: () => Promise<unknown>;
  /** m4: invoices are being issued in step 4; no edits meanwhile. */
  locked?: boolean;
}) {
  const [editing, setEditing] = useState<ServicesDialogTarget | null>(null);
  const monthLabel = billingMonthLabel(month);
  const candidates = drafts.data?.candidates ?? [];
  const cents = drafts.data?.total_cents ?? totalCents(candidates);
  const lateBlocks = drafts.data?.late_block_conflicts ?? [];
  const issued = summary.invoices?.issued ?? 0;
  const c = summary.corrections;
  // Held back and resolved: the list below is read only when there is something.
  const lateCount =
    Math.max(c?.late_blocks_held_back ?? 0, lateBlocks.length) + (c?.late_blocks_nachberechnung ?? 0) + (c?.late_blocks_closed ?? 0);
  // Step 4 done: a Nachberechnung can be issued at once instead of waiting there as a draft.
  const issueDone = deriveMonthOverview(summary).steps.find((step) => step.key === "issue")?.state === "done";
  // M5: with nothing left to issue, the open decisions lead the step.
  const lateFirst = !drafts.isError && !drafts.isPending && candidates.length === 0;
  const late = <LateBlocks month={month} count={lateCount} offerIssue={issueDone} onResolved={onChanged} />;

  return (
    <div className="flex flex-col gap-4">
      {drafts.packetBlock && (
        <ServicePacketBlockAlert
          block={drafts.packetBlock}
          month={month}
          action="kommen Sie danach hierher zurück"
        />
      )}
      {drafts.prepareBlocked && !drafts.packetBlock && (
        <Alert>
          <CircleAlert aria-hidden="true" />
          <AlertDescription className="flex flex-col items-start gap-3">
            <span>Die Angaben zum Leistungspaket sind jetzt vollständig. Legen Sie die Rechnungsentwürfe erneut an.</span>
            <Button variant="outline" onClick={drafts.prepareAgain} disabled={drafts.preparing}>
              Rechnungsentwürfe anlegen
            </Button>
          </AlertDescription>
        </Alert>
      )}
      {drafts.prepareFailed && (
        <Alert variant="destructive" role="alert">
          <CircleAlert aria-hidden="true" />
          <AlertTitle>Die Rechnungsentwürfe konnten nicht angelegt werden.</AlertTitle>
          <AlertDescription className="flex flex-col items-start gap-3">
            <span>Bitte versuchen Sie es erneut. Es wurden keine Rechnungen ausgestellt.</span>
            <Button variant="outline" className="text-text-primary" onClick={drafts.prepareAgain} disabled={drafts.preparing}>
              Erneut versuchen
            </Button>
          </AlertDescription>
        </Alert>
      )}

      {drafts.isError ? (
        <Alert variant="destructive">
          <CircleAlert aria-hidden="true" />
          <AlertTitle>Die Rechnungsentwürfe für {monthLabel} konnten nicht geladen werden.</AlertTitle>
          <AlertDescription className="flex flex-col items-start gap-3">
            <span>Bitte versuchen Sie es erneut.</span>
            <Button variant="outline" className="text-text-primary" onClick={() => drafts.refetch()}>
              Erneut versuchen
            </Button>
          </AlertDescription>
        </Alert>
      ) : drafts.isPending ? (
        <DraftsSkeleton preparing={drafts.preparing} />
      ) : candidates.length === 0 ? (
        // M5: what still needs a decision comes first; the "done" line follows
        // with a text link (not a second button next to the decisions).
        <>
          {lateFirst && late}
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-body text-text-secondary">
            <CircleCheck className="size-4 text-green" strokeWidth={1.75} aria-hidden="true" />
            {issued > 0
              ? `${lateBlocks.length > 0 ? "Alle anderen" : "Alle"} SGB-XI-Leistungen für ${monthLabel} sind abgerechnet.`
              : `Für ${monthLabel} gibt es keine SGB-XI-Rechnungsentwürfe.`}
            {issued > 0 && (
              <Link href={`/rechnungen?monat=${month}`} className={cn(buttonVariants({ variant: "link" }), "h-auto px-0")}>
                Rechnungen ansehen
              </Link>
            )}
          </p>
        </>
      ) : (
        <>
          <p className="text-body text-text-primary">
            {draftsHeadline(candidates.length, month, drafts.created)}
          </p>
          <Table flush rows="tall">
            <TableHeader>
              <TableRow>
                <TableHead>Patient</TableHead>
                <TableHead>Leistungszeitraum</TableHead>
                <TableHead className="text-right">Rechnungsbetrag</TableHead>
                <TableHead className="w-0"><span className="sr-only">Aktion</span></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {candidates.map((candidate) => (
                <DraftRow key={candidate.billing_detail_id} candidate={candidate} onEdit={setEditing} locked={locked} />
              ))}
            </TableBody>
            <TableFooter>
              <TableRow>
                <TableCell colSpan={2} className="font-semibold text-text-primary">
                  Summe
                </TableCell>
                <TableCell className="text-right font-semibold whitespace-nowrap tabular-nums text-text-primary">
                  {countAndTotal(candidates.length, cents)}
                </TableCell>
                <TableCell />
              </TableRow>
            </TableFooter>
          </Table>
        </>
      )}

      {!lateFirst && late}

      <ServicesDialog
        target={editing}
        onOpenChange={(open) => !open && setEditing(null)}
        onSaved={onChanged}
      />
    </div>
  );
}

function DraftRow({
  candidate,
  onEdit,
  locked,
}: {
  candidate: SgbxiInvoiceCandidate;
  onEdit: (target: ServicesDialogTarget) => void;
  locked: boolean;
}) {
  const packetOnly = candidate.event_type === "ServicePacket";
  const failed = candidate.issue_failed ?? !!candidate.invoice_number;
  return (
    <TableRow>
      <TableCell className="whitespace-normal">
        <span className="block font-medium text-text-primary">{candidate.patient_name}</span>
        {candidate.nachberechnung && (
          <StatusBadge tone="neutral" className="mt-1" title={nachberechnungHint(candidate.nachberechnung)}>
            {nachberechnungBadge(candidate.nachberechnung)}
          </StatusBadge>
        )}
        {failed && (
          <StatusBadge tone="danger" className="mt-1">
            Ausstellung fehlgeschlagen · Nr. {candidate.invoice_number}
          </StatusBadge>
        )}
      </TableCell>
      <TableCell className="tabular-nums">
        {candidate.period_start_date || candidate.period_end_date
          ? formatPeriod(candidate.period_start_date, candidate.period_end_date)
          : candidate.service_period || "–"}
      </TableCell>
      <TableCell className="text-right whitespace-nowrap">
        <span className="block font-medium tabular-nums text-text-primary">{formatEuro(draftCents(candidate) / 100)}</span>
        {(packetOnly || candidate.service_packet_amount > 0) && (
          <span className="block text-caption text-text-secondary">
            {packetOnly ? "Leistungspaket" : `inkl. ${formatEuro(candidate.service_packet_amount)} Leistungspaket`}
          </span>
        )}
      </TableCell>
      <TableCell className="text-right">
        {packetOnly ? (
          <span className="sr-only">Keine Leistungen zu bearbeiten</span>
        ) : (
          // M6: a quiet row action, so the amounts carry the weight.
          <Button
            variant="ghost"
            size="sm"
            className="text-primary"
            disabled={locked}
            onClick={() =>
              onEdit({
                billingDetailId: candidate.billing_detail_id,
                patientName: candidate.patient_name,
                eventType: candidate.event_type,
                periodStart: candidate.period_start_date,
                periodEnd: candidate.period_end_date,
                servicePacketAmount: candidate.service_packet_amount,
              })
            }
          >
            <Pencil strokeWidth={1.75} aria-hidden="true" />
            Leistungen bearbeiten
            <span className="sr-only">: {candidate.patient_name}</span>
          </Button>
        )}
      </TableCell>
    </TableRow>
  );
}

/** Loading at the table's final size; no placeholder text (spec "Page states"). */
function DraftsSkeleton({ preparing }: { preparing: boolean }) {
  return (
    <div className="flex flex-col gap-3" role="status" aria-label={preparing ? "Rechnungsentwürfe werden angelegt" : "Rechnungsentwürfe werden geladen"}>
      <Skeleton className="h-5 w-72 max-w-full" />
      <div className="table-flush">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="flex h-14 items-center gap-4 border-b border-border-subtle pr-[max(1rem,var(--flush-right))] pl-[max(1rem,var(--flush-left))] last:border-0">
            <Skeleton className="h-4 w-40" />
            <Skeleton className="h-4 w-44" />
            <Skeleton className="ml-auto h-4 w-20" />
            <Skeleton className="h-8 w-44" />
          </div>
        ))}
      </div>
    </div>
  );
}
