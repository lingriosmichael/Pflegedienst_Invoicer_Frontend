"use client";

import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { ChevronDown, ChevronUp } from "lucide-react";
import { BillingDetail, updateBillingStatusAPI } from "@/lib/api";
import { Badge } from "@/components/ui/badge";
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
  sent: "Versendet",
  paid: "Bezahlt",
};
const STATUS_VARIANTS: Record<string, "outline" | "secondary" | "default"> = {
  "": "outline",
  invoice_needed: "secondary",
  sent: "default",
  paid: "default",
};

function getNextStatus(status: string): string | null {
  if (status === "paid") return null;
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
  const [status, setStatus] = useState(billingDetail.billing_status);
  const [pendingStatus, setPendingStatus] = useState<string | null>(null);

  const updateStatus = useMutation({
    mutationFn: (newStatus: string) => updateBillingStatusAPI(billingDetail.billing_detail_id, newStatus),
    onSuccess: (_, newStatus) => {
      setStatus(newStatus);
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
      <TableRow className="cursor-pointer" onClick={() => setOpen((o) => !o)}>
        <TableCell className="w-8">
          {open ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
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
                <Badge
                  variant={STATUS_VARIANTS[status] ?? "outline"}
                  className={status !== "paid" ? "cursor-pointer" : "cursor-not-allowed opacity-70"}
                  onClick={() => status !== "paid" && nextStatus && setPendingStatus(nextStatus)}
                />
              }
            >
              {STATUS_LABELS[status] ?? status}
            </TooltipTrigger>
            <TooltipContent>{status === "paid" ? "Status ist endgültig" : "Klicken um Status zu ändern"}</TooltipContent>
          </Tooltip>
        </TableCell>
        <TableCell>{formatDate(billingDetail.date_invoice_created)}</TableCell>
        <TableCell>{formatDate(billingDetail.date_invoice_sent)}</TableCell>
        <TableCell>
          {daysOutstanding !== null ? (
            <Badge variant={daysOutstanding > 15 ? "destructive" : "outline"}>{daysOutstanding} Tage</Badge>
          ) : (
            "-"
          )}
        </TableCell>
      </TableRow>

      {open && (
        <TableRow>
          <TableCell colSpan={10} className="p-0">
            <ExpandedRow billingDetail={billingDetail} onSaved={onSaved} />
          </TableCell>
        </TableRow>
      )}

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
