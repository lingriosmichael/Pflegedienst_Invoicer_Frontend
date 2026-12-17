"use client";

import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { toast } from "@/lib/toast";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { ChevronDown } from "lucide-react";
import { BillingDetail, updateBillingStatusAPI } from "@/lib/api";
import { Badge } from "@/components/ui/badge";
import { StatusBadge, billingStatus } from "@/components/ui/status-badge";
import { TableCell, TableRow } from "@/components/ui/table";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { eventTypeLabel, formatDate, formatEuro, formatPeriod } from "@/lib/format";
import { ExpandedRow } from "./expanded-row";

const STATUS_ORDER = ["", "invoice_needed", "sent", "paid"];
const FINAL_STATUSES = ["paid", "covered_insurance", "not_needed"];

function getNextStatus(status: string): string | null {
  if (["paid", "covered_insurance", "not_needed"].includes(status)) return null;
  const idx = STATUS_ORDER.indexOf(status);
  return idx === -1 ? "invoice_needed" : STATUS_ORDER[idx + 1];
}


export function BillingRow({ billingDetail, onSaved }: { billingDetail: BillingDetail; onSaved: () => void }) {
  const [open, setOpen] = useState(false);
  const status = billingDetail.billing_status;
  const [pendingStatus, setPendingStatus] = useState<string | null>(null);
  const reduceMotion = useReducedMotion();

  const updateStatus = useMutation({
    mutationFn: (newStatus: string) => updateBillingStatusAPI(billingDetail.billing_detail_id, newStatus),
    onSuccess: () => {
      setPendingStatus(null);
      onSaved();
    },
    onError: (e) => {
      toast.error(e instanceof Error ? e.message : "Der Status konnte nicht geändert werden.");
      setPendingStatus(null);
    },
  });

  const nextStatus = getNextStatus(status);
  const isFinal = FINAL_STATUSES.includes(status);
  const current = billingStatus(status, billingDetail.invoice_number, billingDetail.pdf_state);
  const pending = pendingStatus ? billingStatus(pendingStatus, billingDetail.invoice_number) : null;

  let daysOutstanding: number | null = null;
  if (status === "sent" && billingDetail.date_invoice_sent) {
    const sentDate = new Date(billingDetail.date_invoice_sent);
    if (!Number.isNaN(sentDate.getTime())) {
      // eslint-disable-next-line react-hooks/purity -- intentional: "days since sent" is meant to reflect wall-clock time on each render
      daysOutstanding = Math.floor((Date.now() - sentDate.getTime()) / 86_400_000);
    }
  }

  return (
    <>
      <TableRow
        className="cursor-pointer hover:bg-surface-hover aria-expanded:bg-surface-selected"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
      >
        <TableCell className="w-8 pr-0 pl-4">
          <motion.span
            className="inline-flex"
            animate={{ rotate: open ? 180 : 0 }}
            transition={{ duration: reduceMotion ? 0 : 0.15 }}
          >
            <ChevronDown className="size-4 text-text-secondary" strokeWidth={1.75} aria-hidden="true" />
          </motion.span>
        </TableCell>
        <TableCell className="px-2 font-medium text-text-primary tabular-nums">{formatPeriod(billingDetail.period_start_date, billingDetail.period_end_date, "-")}</TableCell>
        <TableCell className="px-2">
          <Badge variant="outline">{eventTypeLabel(billingDetail.event_type)}</Badge>
        </TableCell>
        <TableCell className="px-2 tabular-nums">{billingDetail.invoice_number || "-"}</TableCell>
        <TableCell className="px-2 text-right tabular-nums">{formatEuro(billingDetail.sum_total)}</TableCell>
        <TableCell className="px-2 text-right tabular-nums">{formatEuro(billingDetail.sum_covered)}</TableCell>
        <TableCell
          className="px-2 text-right font-semibold text-text-primary tabular-nums"
          title={billingDetail.service_packet_amount > 0 ? "inkl. 40,00 € Leistungspaket" : undefined}
        >
          {formatEuro(billingDetail.patient_pays)}
          {billingDetail.service_packet_amount > 0 && <span className="sr-only"> inkl. 40,00 € Leistungspaket</span>}
        </TableCell>
        <TableCell className="px-2" onClick={(e) => e.stopPropagation()}>
          <div className="flex items-center gap-1.5">
            <Tooltip>
              {isFinal ? (
                // Final: no action, so no button and no fading (the tooltip says why).
                <TooltipTrigger render={<StatusBadge tone={current.tone} className="cursor-default" />}>
                  {current.label}
                </TooltipTrigger>
              ) : (
                // A real button so the status change is reachable by keyboard; same handler as before.
                <TooltipTrigger
                  render={
                    <button
                      type="button"
                      className="group/status cursor-pointer rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                      onClick={() => nextStatus && setPendingStatus(nextStatus)}
                    />
                  }
                >
                  {/* Hover: a ring in the badge's own colour, so it reads as clickable. */}
                  <StatusBadge
                    tone={current.tone}
                    className="ring-current/0 transition-shadow duration-150 group-hover/status:ring-1 group-hover/status:ring-current/40 motion-reduce:transition-none"
                  >
                    {current.label}
                  </StatusBadge>
                  <span className="sr-only"> – Status ändern</span>
                </TooltipTrigger>
              )}
              <TooltipContent>{isFinal ? "Der Status ist endgültig." : "Klicken, um den Status zu ändern."}</TooltipContent>
            </Tooltip>
            {billingDetail.pdf_state === "outdated" && status === "invoice_needed" && (
              // V6: the lines were changed after the PDF was created.
              <StatusBadge tone="warning" icon title="Das PDF zeigt noch die alten Beträge. Bitte neu erstellen.">
                PDF veraltet
              </StatusBadge>
            )}
            {daysOutstanding !== null && (
              // "Tage offen" sits next to "Versendet" (it only exists for sent invoices), so the
              // table fits at 1440 px. Long-unpaid is amber, not red: red is for errors (brand-to-code §1.4).
              <StatusBadge
                tone={daysOutstanding > 15 ? "warning" : "neutral"}
                className="tabular-nums"
                title={`${daysOutstanding} ${daysOutstanding === 1 ? "Tag" : "Tage"} offen`}
              >
                {daysOutstanding} {daysOutstanding === 1 ? "Tag" : "Tage"}
                <span className="sr-only"> offen</span>
              </StatusBadge>
            )}
          </div>
        </TableCell>
        <TableCell className="px-2 text-right tabular-nums">{formatDate(billingDetail.date_invoice_created, "-")}</TableCell>
        <TableCell className="pr-4 pl-2 text-right tabular-nums">{formatDate(billingDetail.date_invoice_sent, "-")}</TableCell>
      </TableRow>

      <TableRow className="border-0">
        <TableCell colSpan={10} className="h-auto p-0">
          <AnimatePresence initial={false}>
            {open && (
              <motion.div
                key="expanded"
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: "auto", opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                transition={{ duration: reduceMotion ? 0 : 0.2, ease: "easeOut" }}
                className="sticky left-0 w-[100cqw] overflow-hidden"
              >
                <ExpandedRow billingDetail={billingDetail} onSaved={onSaved} />
              </motion.div>
            )}
          </AnimatePresence>
        </TableCell>
      </TableRow>

      <AlertDialog open={!!pendingStatus} onOpenChange={(o) => !o && setPendingStatus(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Status ändern</AlertDialogTitle>
            <AlertDialogDescription>
              Möchten Sie den Status von <strong>{current.label}</strong> auf{" "}
              <strong>{pending?.label ?? ""}</strong> ändern?
              <br />
              Diese Änderung kann nicht rückgängig gemacht werden.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Abbrechen</AlertDialogCancel>
            <AlertDialogAction onClick={() => pendingStatus && updateStatus.mutate(pendingStatus)}>
              Bestätigen
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
