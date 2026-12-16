"use client";

import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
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
import { ExpandedRow } from "./expanded-row";

const STATUS_ORDER = ["", "invoice_needed", "sent", "paid"];
const euro = new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR" });

function getNextStatus(status: string): string | null {
  if (["paid", "covered_insurance", "not_needed"].includes(status)) return null;
  const idx = STATUS_ORDER.indexOf(status);
  return idx === -1 ? "invoice_needed" : STATUS_ORDER[idx + 1];
}

function formatDate(value: string | null): string {
  if (!value) return "-";
  if (/^\d{2}\.\d{2}\.\d{2,4}$/.test(value)) return value;
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric" });
}

function formatPeriod(start: string, end: string): string {
  if (!start && !end) return "-";
  return `${start} – ${end}`;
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
  const current = billingStatus(status, billingDetail.invoice_number);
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
        <TableCell className="w-8">
          <motion.span
            className="inline-flex"
            animate={{ rotate: open ? 180 : 0 }}
            transition={{ duration: reduceMotion ? 0 : 0.15 }}
          >
            <ChevronDown className="size-4 text-text-secondary" strokeWidth={1.75} aria-hidden="true" />
          </motion.span>
        </TableCell>
        <TableCell className="font-medium text-text-primary tabular-nums">{formatPeriod(billingDetail.period_start_date, billingDetail.period_end_date)}</TableCell>
        <TableCell>
          <Badge variant="outline">{billingDetail.event_type}</Badge>
        </TableCell>
        <TableCell className="tabular-nums">{billingDetail.invoice_number || "-"}</TableCell>
        <TableCell className="text-right tabular-nums">{euro.format(billingDetail.sum_total)}</TableCell>
        <TableCell className="text-right tabular-nums">{euro.format(billingDetail.sum_covered)}</TableCell>
        <TableCell onClick={(e) => e.stopPropagation()}>
          <Tooltip>
            <TooltipTrigger
              render={
                <StatusBadge
                  tone={current.tone}
                  className={!(["paid", "covered_insurance", "not_needed"].includes(status)) ? "cursor-pointer" : "cursor-not-allowed opacity-70"}
                  onClick={() => nextStatus && setPendingStatus(nextStatus)}
                />
              }
            >
              {current.label}
            </TooltipTrigger>
            <TooltipContent>{["paid", "covered_insurance", "not_needed"].includes(status) ? "Der Status ist endgültig." : "Klicken, um den Status zu ändern."}</TooltipContent>
          </Tooltip>
        </TableCell>
        <TableCell className="text-right tabular-nums">{formatDate(billingDetail.date_invoice_created)}</TableCell>
        <TableCell className="text-right tabular-nums">{formatDate(billingDetail.date_invoice_sent)}</TableCell>
        <TableCell className="text-right">
          {daysOutstanding !== null ? (
            // Long-unpaid is amber, not red: red is for errors only (brand-to-code §1.4).
            <StatusBadge tone={daysOutstanding > 15 ? "warning" : "neutral"} className="tabular-nums">
              {daysOutstanding} {daysOutstanding === 1 ? "Tag" : "Tage"}
            </StatusBadge>
          ) : (
            "-"
          )}
        </TableCell>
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
