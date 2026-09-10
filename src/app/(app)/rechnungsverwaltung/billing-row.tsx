"use client";

import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { ChevronDown } from "lucide-react";
import { BillingDetail, updateBillingStatusAPI } from "@/lib/api";
import { Badge } from "@/components/ui/badge";
import { StatusBadge, type StatusTone } from "@/components/ui/status-badge";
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
const STATUS_LABELS: Record<string, string> = {
  "": "-",
  invoice_needed: "Offen",
  covered_insurance: "Vollständig gedeckt",
  not_needed: "Nicht erforderlich",
  sent: "Versendet",
  paid: "Bezahlt",
};
const STATUS_TONES: Record<string, StatusTone> = {
  "": "neutral",
  invoice_needed: "warning",
  covered_insurance: "success",
  not_needed: "neutral",
  sent: "info",
  paid: "success",
};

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
  return parsed.toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "2-digit" });
}

function formatPeriod(start: string, end: string): string {
  if (!start && !end) return "-";
  return `${start} - ${end}`;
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
      toast.error(e instanceof Error ? e.message : "Fehler beim Status-Update");
      setPendingStatus(null);
    },
  });

  const nextStatus = getNextStatus(status);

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
        className="cursor-pointer"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
      >
        <TableCell className="w-8">
          <motion.span
            className="inline-flex"
            animate={{ rotate: open ? 180 : 0 }}
            transition={{ duration: reduceMotion ? 0 : 0.18 }}
          >
            <ChevronDown className="h-4 w-4 text-text-muted" />
          </motion.span>
        </TableCell>
        <TableCell>{formatPeriod(billingDetail.period_start_date, billingDetail.period_end_date)}</TableCell>
        <TableCell>
          <Badge variant="outline">{billingDetail.event_type}</Badge>
        </TableCell>
        <TableCell>{billingDetail.invoice_number || "-"}</TableCell>
        <TableCell>€{billingDetail.sum_total.toFixed(2)}</TableCell>
        <TableCell>€{billingDetail.sum_covered.toFixed(2)}</TableCell>
        <TableCell onClick={(e) => e.stopPropagation()}>
          <Tooltip>
            <TooltipTrigger
              render={
                <StatusBadge
                  tone={STATUS_TONES[status] ?? "neutral"}
                  className={!(["paid", "covered_insurance", "not_needed"].includes(status)) ? "cursor-pointer" : "cursor-not-allowed opacity-70"}
                  onClick={() => nextStatus && setPendingStatus(nextStatus)}
                />
              }
            >
              {STATUS_LABELS[status] ?? status}
            </TooltipTrigger>
            <TooltipContent>{["paid", "covered_insurance", "not_needed"].includes(status) ? "Status ist endgültig" : "Klicken um Status zu ändern"}</TooltipContent>
          </Tooltip>
        </TableCell>
        <TableCell>{formatDate(billingDetail.date_invoice_created)}</TableCell>
        <TableCell>{formatDate(billingDetail.date_invoice_sent)}</TableCell>
        <TableCell>
          {daysOutstanding !== null ? (
            <StatusBadge tone={daysOutstanding > 15 ? "danger" : "neutral"}>{daysOutstanding} Tage</StatusBadge>
          ) : (
            "-"
          )}
        </TableCell>
      </TableRow>

      <TableRow className="border-0 hover:bg-transparent">
        <TableCell colSpan={10} className="p-0">
          <AnimatePresence initial={false}>
            {open && (
              <motion.div
                key="expanded"
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: "auto", opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                transition={{ duration: reduceMotion ? 0 : 0.2, ease: "easeInOut" }}
                className="overflow-hidden"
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
              Möchten Sie den Status von <strong>{STATUS_LABELS[status]}</strong> auf{" "}
              <strong>{pendingStatus ? STATUS_LABELS[pendingStatus] : ""}</strong> ändern?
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
