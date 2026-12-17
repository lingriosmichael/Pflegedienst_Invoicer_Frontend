"use client";

import { Fragment, Suspense, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, ChevronDown, ChevronRight, CircleCheck, Download, FileUp, Loader2, ShieldCheck, TriangleAlert } from "lucide-react";
import { toast } from "@/lib/toast";
import {
  confirmReconciliationPrivateAmountAPI,
  dismissReconciliationItemAPI,
  getEligibleReconciliationInvoicesAPI,
  getReconciliationItemDetailAPI,
  issueEligibleReconciliationInvoiceAPI,
  listReconciliationBatchesAPI,
  listReconciliationItemsAPI,
  parseReconciliationSourceAPI,
  registerReconciliationSourceAPI,
  retryReconciliationMatchingAPI,
  uploadPdfAPI,
  viewBillingPdfAPI,
  type EligibleReconciliationInvoice,
  type ReconciliationBatch,
  type ReconciliationItem,
} from "@/lib/api";
import { closingHref, isBillingMonth } from "@/lib/billing-month";
import { plural } from "@/lib/month-issue";
import { batchFileName, RZH_REASON_LABELS, storedFileDisplayName } from "@/lib/rzh-cases";
import { confirmTexts, dismissTexts, displayName, issueEntlastungTexts, itemPatientName, rzhErrorText } from "@/lib/rzh-review";
import { AssignDialog } from "@/components/rzh/assign-dialog";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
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
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PageHeader } from "@/components/ui/page-header";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { RECONCILIATION_STATUS, RZH_STATUS, StatusBadge, billingStatus, statusFor } from "@/components/ui/status-badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatBillingMonth, formatEuro, formatPeriod } from "@/lib/format";
import { cn } from "@/lib/utils";

// Keys are the backend's reason_code constants (shared with step 2 "RZH prüfen").
const reasonLabels = RZH_REASON_LABELS;

const batchWarningLabels: Record<string, string> = {
  "Incomplete RZH table row requires manual review":
    "Ein Eintrag konnte nicht vollständig gelesen werden – bitte im PDF prüfen.",
  "Incomplete patient-level settlement block requires manual review":
    "Ein Patienteneintrag ist unvollständig – bitte im PDF prüfen.",
  "Invalid patient-level settlement amount requires manual review":
    "Ein Betrag konnte nicht gelesen werden – bitte im PDF prüfen.",
  "Zero-value settlement block requires manual review":
    "Ein Eintrag über 0,00 € – bitte im PDF prüfen.",
  "Grouped RZH transaction amount does not reconcile to patient-level lines":
    "Sammelbuchung: Die Patientenbeträge ergeben nicht den Gesamtbetrag – bitte im PDF prüfen.",
};

function BatchHints({ batch }: { batch: ReconciliationBatch }) {
  const warnings = batch.warnings ?? [];
  const notes = batch.notes ?? [];
  if (!warnings.length && !notes.length) {
    return batch.manual_review_count ? <>{plural(batch.manual_review_count, "Eintrag im PDF prüfen", "Einträge im PDF prüfen")}</> : <>—</>;
  }
  return (
    <div className="flex flex-col gap-1">
      {warnings.map((warning) => (
        <p key={warning} className="text-warning-foreground">{batchWarningLabels[warning] ?? warning}</p>
      ))}
      {notes.map((note) => <p key={note}>Info: {note}</p>)}
    </div>
  );
}

function euroFromCents(cents: number): string {
  return new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR" }).format(Math.abs(cents) / 100);
}

function euroFromAmount(amount: number | null): string {
  return amount == null ? "—" : new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR" }).format(amount);
}

// RZH statements print dates as DD.MM.YY (2-digit year); parse defensively for
// either 2- or 4-digit years since the raw evidence uses the short form.
function fullYearFromGermanDate(date: string | null): { month: number; year: number } | null {
  const match = date ? /^(\d{2})\.(\d{2})\.(\d{2}|\d{4})$/.exec(date) : null;
  if (!match) return null;
  const yearPart = match[3];
  const year = yearPart.length === 2 ? 2000 + Number(yearPart) : Number(yearPart);
  return { month: Number(match[2]), year };
}


/** R6: the 2026 reference balance after this entry; hidden for other years (only 2026 exists). */
function balance2026(item: ReconciliationItem): number | null {
  const parsed = fullYearFromGermanDate(item.service_period_start) ?? fullYearFromGermanDate(item.service_period_end);
  return parsed?.year === 2026 ? item.entlastung_balance_after : null;
}

/** Loading: rows at their final height, no counts, no text (R10). */
function ListSkeleton({ label }: { label: string }) {
  return (
    <div className="flex flex-col gap-2" aria-busy="true">
      <span className="sr-only" role="status">{label}</span>
      {[0, 1, 2].map((key) => (
        <Skeleton key={key} className="h-12 w-full" />
      ))}
    </div>
  );
}

function ageInDays(timestamp: string | null): number | null {
  if (!timestamp) return null;
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) return null;
  return Math.max(0, Math.floor((Date.now() - date.getTime()) / 86_400_000));
}

function DetailField({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="flex justify-between gap-4 py-1 text-table">
      <dt className="text-text-secondary">{label}</dt>
      <dd className="text-right font-medium text-text-primary">{value ?? "—"}</dd>
    </div>
  );
}

function ReconciliationItemDetailRow({
  reconciliationItemId,
  colSpan,
  balance2026,
}: {
  reconciliationItemId: string;
  colSpan: number;
  /** R6: Restguthaben Entlastung 2026 laut App after this entry; null for other years. */
  balance2026: number | null;
}) {
  const detailQuery = useQuery({
    queryKey: ["rzh-reconciliation-item-detail", reconciliationItemId],
    queryFn: () => getReconciliationItemDetailAPI(reconciliationItemId),
  });

  return (
    <TableRow className="bg-surface-subtle">
      <TableCell colSpan={colSpan} className="h-auto p-0">
        {detailQuery.isLoading ? (
          <div className="flex items-center gap-2 p-5 text-table text-text-secondary" role="status">
            <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" /> Details werden geladen…
          </div>
        ) : detailQuery.data ? (
          <div className="grid grid-cols-1 gap-4 p-5 md:grid-cols-2">
            <div className="rounded-lg border border-border-default bg-surface p-4 whitespace-normal">
              <p className="mb-2 text-label font-semibold text-text-secondary">
                Korrektur laut RZH-Abrechnung
                {detailQuery.data.correction.source_file_name ? ` · ${storedFileDisplayName(detailQuery.data.correction.source_file_name)}` : ""}
              </p>
              <dl>
                <DetailField label="Patient (lt. PDF)" value={detailQuery.data.correction.patient_name_raw} />
                <DetailField label="Versicherungsnummer" value={detailQuery.data.correction.insurance_number} />
                <DetailField label="Pflegekonto" value={detailQuery.data.correction.care_account} />
                <DetailField
                  label="Pflegezeitraum lt. RZH"
                  value={
                    detailQuery.data.correction.service_period_start || detailQuery.data.correction.service_period_end
                      ? formatPeriod(detailQuery.data.correction.service_period_start, detailQuery.data.correction.service_period_end, "—")
                      : null
                  }
                />
                <DetailField label="RZH-Vorgangsnummer" value={detailQuery.data.correction.rzh_transaction_number} />
                <DetailField label="Urspr. Rechnung" value={detailQuery.data.correction.original_invoice_number} />
                <DetailField label="Betrag" value={euroFromCents(detailQuery.data.correction.amount_cents)} />
                <DetailField label="Grund" value={reasonLabels[detailQuery.data.correction.reason_code] || detailQuery.data.correction.reason_code} />
              </dl>
              {detailQuery.data.correction.reason_raw && (
                <p className="mt-2 border-t pt-2 text-label text-text-secondary">
                  Begründung (Originaltext): <span className="italic">„{detailQuery.data.correction.reason_raw}“</span>
                </p>
              )}
            </div>
            <div className="rounded-lg border border-border-default bg-surface p-4 whitespace-normal">
              <p className="mb-2 text-label font-semibold text-text-secondary">Zugeordnete Leistung</p>
              {detailQuery.data.claim ? (
                <dl>
                  <DetailField label="Patient" value={detailQuery.data.claim.patient_name} />
                  <DetailField label="Versicherungsnummer" value={detailQuery.data.claim.insurance_number} />
                  <DetailField label="Abrechnungsmonat" value={detailQuery.data.claim.invoicing_month ? formatBillingMonth(detailQuery.data.claim.invoicing_month, "long") : null} />
                  <DetailField
                    label="Leistungszeitraum"
                    value={formatPeriod(detailQuery.data.claim.period_start_date, detailQuery.data.claim.period_end_date, "—")}
                  />
                  <DetailField
                    label="Ursprünglich abgerechnet"
                    value={detailQuery.data.claim.sum_total != null ? new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR" }).format(detailQuery.data.claim.sum_total) : null}
                  />
                  <DetailField
                    label="Von der Kasse bezahlt"
                    value={detailQuery.data.claim.sum_covered != null ? new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR" }).format(detailQuery.data.claim.sum_covered) : null}
                  />
                  {balance2026 != null && <DetailField label="Restguthaben Entlastung 2026 laut App" value={euroFromAmount(balance2026)} />}
                  {/* R11: amount and Rechnungsstatus exactly as in Rechnungsverwaltung. */}
                  <DetailField
                    label="Rechnungsbetrag"
                    value={detailQuery.data.claim.patient_pays != null ? formatEuro(detailQuery.data.claim.patient_pays) : null}
                  />
                  <DetailField
                    label="Rechnungsstatus"
                    value={detailQuery.data.claim.billing_status != null ? <StatusBadge status={billingStatus(detailQuery.data.claim.billing_status, detailQuery.data.claim.invoice_number, detailQuery.data.claim.pdf_state)} /> : null}
                  />
                  <DetailField
                    label="Stand im RZH-Abgleich"
                    value={detailQuery.data.claim.reconciliation_status ? <StatusBadge status={statusFor(RECONCILIATION_STATUS, detailQuery.data.claim.reconciliation_status)} /> : null}
                  />
                </dl>
              ) : (
                <p className="text-table text-text-secondary">Noch keiner Leistung zugeordnet.</p>
              )}
            </div>
          </div>
        ) : (
          <p className="p-5 text-table text-danger-foreground">Die Details konnten nicht geladen werden.</p>
        )}
      </TableCell>
    </TableRow>
  );
}

function subscribeHash(onChange: () => void) {
  window.addEventListener("hashchange", onChange);
  return () => window.removeEventListener("hashchange", onChange);
}

function RzhAbgleich() {
  const queryClient = useQueryClient();
  // From "Monat abschließen", step 2 (spec "Changes to existing screens").
  const monatParam = useSearchParams().get("monat");
  const month = isBillingMonth(monatParam) ? monatParam : null;
  const [selectedItem, setSelectedItem] = useState<ReconciliationItem | null>(null);
  const [confirmationTarget, setConfirmationTarget] = useState<ReconciliationItem | null>(null);
  const [statementFile, setStatementFile] = useState<File | null>(null);
  // Collapsed: the month's file is registered at import (D2). Open via #erfassen.
  const linkedToUpload = useSyncExternalStore(subscribeHash, () => window.location.hash === "#erfassen", () => false);
  const [uploadToggled, setUploadOpen] = useState<boolean | null>(null);
  const uploadOpen = uploadToggled ?? linkedToUpload;
  const [expandedItemIds, setExpandedItemIds] = useState<Set<string>>(new Set());
  const [dismissTarget, setDismissTarget] = useState<ReconciliationItem | null>(null);
  const [dismissReason, setDismissReason] = useState("");
  const [issueTarget, setIssueTarget] = useState<EligibleReconciliationInvoice | null>(null);
  const [issuedInvoice, setIssuedInvoice] = useState<{ billingDetailId: string; number: number | null; name: string } | null>(null);
  const confirmCancelRef = useRef<HTMLButtonElement>(null);
  const issueCancelRef = useRef<HTMLButtonElement>(null);

  const itemsQuery = useQuery({
    queryKey: ["rzh-reconciliation-items"],
    queryFn: () => listReconciliationItemsAPI().then((result) => result.items || []),
  });
  const eligibleQuery = useQuery({
    queryKey: ["rzh-eligible-invoices"],
    queryFn: () => getEligibleReconciliationInvoicesAPI().then((result) => result.invoices || []),
  });
  const batchesQuery = useQuery({
    queryKey: ["rzh-reconciliation-batches"],
    queryFn: () => listReconciliationBatchesAPI().then((result) => result.batches || []),
  });

  // #pruefen / #freigegeben from "Monat abschließen": the lists load after the
  // browser's own jump to the anchor, so jump once more when they are there.
  const scrolledToHash = useRef(false);
  const listsLoaded = !itemsQuery.isLoading && !eligibleQuery.isLoading;
  useEffect(() => {
    if (!listsLoaded || scrolledToHash.current) return;
    scrolledToHash.current = true;
    const hash = window.location.hash;
    if (hash === "#pruefen" || hash === "#freigegeben") document.getElementById(hash.slice(1))?.scrollIntoView({ block: "start" });
  }, [listsLoaded]);

  // R10: a list that could not be loaded is hidden; one page-level alert says so.
  const itemsFailed = itemsQuery.isError && !itemsQuery.data;
  const eligibleFailed = eligibleQuery.isError && !eligibleQuery.data;
  const batchesFailed = batchesQuery.isError && !batchesQuery.data;
  const loadError = itemsFailed || eligibleFailed || batchesFailed;
  const anyFetching = itemsQuery.isFetching || eligibleQuery.isFetching || batchesQuery.isFetching;
  const refetchAll = () => {
    itemsQuery.refetch();
    eligibleQuery.refetch();
    batchesQuery.refetch();
  };

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ["rzh-reconciliation-items"] });
    queryClient.invalidateQueries({ queryKey: ["rzh-eligible-invoices"] });
    queryClient.invalidateQueries({ queryKey: ["rzh-reconciliation-batches"] });
    queryClient.invalidateQueries({ queryKey: ["rzh-cases"] });
  };
  const confirmMutation = useMutation({
    mutationFn: (item: ReconciliationItem) => confirmReconciliationPrivateAmountAPI(item.reconciliation_item_id),
    onSuccess: (result, item) => {
      toast.success(
        `Bestätigt: ${itemPatientName(item)} zahlt ${euroFromCents(Math.round(result.confirmed_amount_owed * 100))}. Die Rechnung können Sie unten ausstellen.`
      );
      setConfirmationTarget(null);
      refresh();
    },
    onError: (error) => toast.error(rzhErrorText(error)),
  });
  const dismissMutation = useMutation({
    mutationFn: ({ item, reason }: { item: ReconciliationItem; reason: string }) => dismissReconciliationItemAPI(item.reconciliation_item_id, reason),
    onSuccess: (_, { item }) => {
      toast.success(`Absetzung für ${itemPatientName(item)} ohne Rechnung abgeschlossen.`);
      setDismissTarget(null);
      setDismissReason("");
      refresh();
    },
    onError: (error) => toast.error(rzhErrorText(error)),
  });
  const issueMutation = useMutation({
    mutationFn: (invoice: EligibleReconciliationInvoice) => issueEligibleReconciliationInvoiceAPI(invoice.billing_detail_id),
    onSuccess: (result, invoice) => {
      setIssueTarget(null);
      setIssuedInvoice({ billingDetailId: invoice.billing_detail_id, number: result.invoice_number, name: displayName(invoice.patient_name) });
      toast.success(result.invoice_number ? `Rechnung ${result.invoice_number} ausgestellt.` : "Rechnung ausgestellt.");
      refresh();
    },
    onError: (error) => {
      setIssueTarget(null);
      toast.error(rzhErrorText(error));
    },
  });
  const downloadMutation = useMutation({
    mutationFn: ({ billingDetailId, number }: { billingDetailId: string; number: number | null }) => viewBillingPdfAPI(billingDetailId, number),
    onSuccess: (_, { number }) => toast.success(number ? `Rechnung ${number} heruntergeladen.` : "Rechnung heruntergeladen."),
    onError: () => toast.error("Das PDF konnte nicht heruntergeladen werden. Bitte versuchen Sie es erneut."),
  });
  const statementMutation = useMutation({
    mutationFn: async (file: File) => {
      const upload = await uploadPdfAPI(file);
      await registerReconciliationSourceAPI(upload.filename);
      return parseReconciliationSourceAPI(upload.filename);
    },
    onSuccess: (result) => {
      const message = `${plural(result.parsed_items, "Absetzung", "Absetzungen")} erfasst, davon ${result.matched_items} zugeordnet`;
      if (result.manual_review_items) {
        toast.warning(`${message}. ${plural(result.manual_review_items, "Eintrag", "Einträge")} bitte im PDF prüfen.`);
      } else {
        toast.success(`${message}. Es wurden keine Beträge geändert.`);
      }
      setStatementFile(null);
      refresh();
    },
    onError: () => toast.error("Die RZH-Datei konnte nicht erfasst werden. Bitte versuchen Sie es erneut."),
  });
  const retryMatchingMutation = useMutation({
    mutationFn: retryReconciliationMatchingAPI,
    onSuccess: (result) => {
      toast.success(
        `${plural(result.newly_matched, "Absetzung", "Absetzungen")} neu zugeordnet, ${result.still_unresolved} weiter offen.`
      );
      refresh();
    },
    onError: (error) => toast.error(rzhErrorText(error)),
  });

  // A confirmed RZH amount moves directly to "Für Privatrechnung freigegeben".
  // Dismissed items are likewise complete. Neither belongs in the active
  // review list after the checkpoint step was removed.
  const reviewableItems = (itemsQuery.data || []).filter(
    (item) => !["reviewed", "applied", "dismissed"].includes(item.apply_status)
  );
  const reviewCount = useMemo(
    () => reviewableItems.filter((item) => item.apply_status !== "reviewed" && item.apply_status !== "applied" && item.apply_status !== "dismissed").length,
    [reviewableItems]
  );
  const agedReviewCount = useMemo(
    () =>
      reviewableItems.filter(
        (item) => item.apply_status !== "reviewed" && item.apply_status !== "applied" && item.apply_status !== "dismissed" && (ageInDays(item.created_at) ?? 0) >= 7
      ).length,
    [reviewableItems]
  );
  const sortedReviewItems = useMemo(() => {
    const sortKey = (date: string | null) => {
      const parsed = fullYearFromGermanDate(date);
      return parsed ? `${parsed.year}${String(parsed.month).padStart(2, "0")}` : "";
    };
    return [...reviewableItems].sort((a, b) => {
      const dateB = sortKey(b.service_period_end) || sortKey(b.service_period_start);
      const dateA = sortKey(a.service_period_end) || sortKey(a.service_period_start);
      return dateB.localeCompare(dateA);
    });
  }, [reviewableItems]);

  return (
    <div className="flex flex-col gap-8">
      <Link
        href={closingHref(month, "rzh")}
        className="-mb-4 flex w-fit items-center gap-1.5 text-label font-medium text-primary underline-offset-4 hover:underline"
      >
        <ArrowLeft className="size-4" strokeWidth={1.75} aria-hidden="true" />
        Zurück zu Monat abschließen
      </Link>
      {/* No intro text (Michael, 17 Dec 2026; R1). */}
      <PageHeader
        title="RZH-Abgleich"
        actions={
          <>
            <Button variant="outline" onClick={() => retryMatchingMutation.mutate()} disabled={retryMatchingMutation.isPending}>
              {retryMatchingMutation.isPending && <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden="true" />}
              Erneut prüfen
            </Button>
            <Button variant="outline" onClick={refetchAll} disabled={itemsQuery.isFetching}>
              {itemsQuery.isFetching && <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden="true" />}
              Aktualisieren
            </Button>
          </>
        }
      />

      {loadError && (
        // R10: one error for the page, no counts, one way out.
        <Alert variant="destructive">
          <TriangleAlert strokeWidth={1.75} aria-hidden="true" />
          <AlertTitle>Der RZH-Abgleich konnte nicht geladen werden.</AlertTitle>
          <AlertDescription>
            <Button variant="outline" className="mt-1 text-text-primary" onClick={refetchAll} disabled={anyFetching}>
              {anyFetching && <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden="true" />}
              Erneut versuchen
            </Button>
          </AlertDescription>
        </Alert>
      )}

      <Card id="erfassen" className="scroll-mt-20 lg:scroll-mt-8">
        <CardHeader>
          <button
            type="button"
            aria-expanded={uploadOpen}
            aria-controls="rzh-upload"
            onClick={() => setUploadOpen(!uploadOpen)}
            className="flex w-fit items-center gap-2 rounded-md text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
          >
            <ChevronDown
              className={cn("size-4 text-text-secondary transition-transform duration-150 motion-reduce:transition-none", !uploadOpen && "-rotate-90")}
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <CardTitle>Andere RZH-Datei erfassen</CardTitle>
          </button>
          {!uploadOpen && (
            <p className="text-label text-text-secondary">
              Die Abrechnungsdatei des Monats wird beim Import schon erfasst. Hier nur eine weitere RZH-Datei hochladen.
            </p>
          )}
        </CardHeader>
        <CardContent id="rzh-upload" hidden={!uploadOpen} className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <div className="flex flex-1 flex-col gap-2">
            <label htmlFor="rzh-statement" className="text-label font-medium text-text-primary">Abrechnungsdatei (PDF)</label>
            {/* The native file input renders "Choose file / No file chosen" in the browser language,
                so it is visually hidden and a German button-styled label opens it. */}
            <div className="flex min-w-0 items-center gap-3">
              <input id="rzh-statement" type="file" accept="application/pdf,.pdf" className="peer sr-only" onChange={(event) => setStatementFile(event.target.files?.[0] || null)} />
              <label
                htmlFor="rzh-statement"
                aria-hidden="true"
                className={cn(buttonVariants({ variant: "outline" }), "cursor-pointer peer-focus-visible:ring-2 peer-focus-visible:ring-primary peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-background")}
              >
                Datei auswählen
              </label>
              <span className="min-w-0 truncate text-table text-text-secondary">{statementFile ? statementFile.name : "Keine Datei ausgewählt"}</span>
            </div>
            <p className="text-label text-text-secondary">Die Datei wird nur als RZH-Nachweis ausgewertet. Es werden keine Leistungen übernommen und keine Rechnungen ausgestellt.</p>
          </div>
          <Button disabled={!statementFile || statementMutation.isPending} onClick={() => statementFile && statementMutation.mutate(statementFile)}>
            {statementMutation.isPending ? <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> : <FileUp strokeWidth={1.75} aria-hidden="true" />}
            Hochladen und auswerten
          </Button>
        </CardContent>
      </Card>

      {!batchesFailed && (
        <Card>
          <CardHeader><CardTitle>RZH-Dateien{batchesQuery.data ? ` (${batchesQuery.data.length})` : ""}</CardTitle></CardHeader>
          <CardContent>
            {!batchesQuery.data ? (
              <ListSkeleton label="RZH-Dateien werden geladen …" />
            ) : batchesQuery.data.length === 0 ? (
              <EmptyState variant="inline" icon={ShieldCheck} title="Noch keine RZH-Datei erfasst." description="Die Abrechnungsdatei wird beim Import in „Monat abschließen“ erfasst." />
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Datei</TableHead>
                    <TableHead>Abrechnungsmonat</TableHead>
                    <TableHead>Stand</TableHead>
                    <TableHead className="text-right">Absetzungen</TableHead>
                    <TableHead className="text-right">Leistung gefunden</TableHead>
                    <TableHead>Hinweise</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {batchesQuery.data.map((batch) => (
                    <TableRow key={batch.batch_id}>
                      <TableCell className="max-w-72 truncate font-medium text-text-primary" title={batchFileName(batch)}>{batchFileName(batch)}</TableCell>
                      <TableCell className="tabular-nums">{formatBillingMonth(batch.abrechnungsmonat, "long", "—")}</TableCell>
                      <TableCell><StatusBadge status={statusFor(RZH_STATUS.parse_status, batch.parse_status === "parsed" || batch.parse_status === "incomplete" ? batch.parse_status : "registered")} /></TableCell>
                      <TableCell className="text-right tabular-nums">{batch.item_count}</TableCell>
                      <TableCell className="text-right tabular-nums">{batch.matched_count}</TableCell>
                      <TableCell className="max-w-80 whitespace-normal text-label text-text-secondary"><BatchHints batch={batch} /></TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      )}

      {agedReviewCount > 0 && (
        <Alert variant="warning"><TriangleAlert strokeWidth={1.75} aria-hidden="true" /><AlertTitle>{agedReviewCount === 1 ? "1 Absetzung ist seit mehr als 7 Tagen offen." : `${agedReviewCount} Absetzungen sind seit mehr als 7 Tagen offen.`}</AlertTitle><AlertDescription>Nach einem neuen Import klicken Sie zuerst „Erneut prüfen“. Ordnen Sie danach zu, bestätigen Sie den Betrag oder schließen Sie die Absetzung ohne Rechnung ab.</AlertDescription></Alert>
      )}

      {!itemsFailed && (
      <Card id="pruefen" className="scroll-mt-20 lg:scroll-mt-8">
        <CardHeader>
          <CardTitle>Absetzungen zur Prüfung{itemsQuery.data ? ` (${reviewCount})` : ""}</CardTitle>
        </CardHeader>
        <CardContent>
          {!itemsQuery.data ? (
            <ListSkeleton label="Absetzungen werden geladen …" />
          ) : sortedReviewItems.length === 0 ? (
            <EmptyState variant="inline" icon={CircleCheck} title="Keine Absetzungen zu prüfen." />
          ) : (
            <Table>
              <TableHeader><TableRow><TableHead className="w-8" /><TableHead>Patient</TableHead><TableHead>Zeitraum</TableHead><TableHead>Grund</TableHead><TableHead className="text-right">Betrag</TableHead><TableHead className="text-right">Restguthaben 2026 laut App</TableHead><TableHead>Aktion</TableHead></TableRow></TableHeader>
              <TableBody>
                {sortedReviewItems.map((item) => {
                  const expanded = expandedItemIds.has(item.reconciliation_item_id);
                  const isOpen = item.apply_status !== "reviewed" && item.apply_status !== "applied" && item.apply_status !== "dismissed";
                  return (
                    <Fragment key={item.reconciliation_item_id}>
                      <TableRow>
                        <TableCell>
                          <button
                            type="button"
                            aria-label={expanded ? "Details ausblenden" : "Details anzeigen"}
                            aria-expanded={expanded}
                            className="flex size-8 items-center justify-center rounded-md text-text-secondary hover:bg-surface-hover hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
                            onClick={() =>
                              setExpandedItemIds((ids) => {
                                const next = new Set(ids);
                                if (next.has(item.reconciliation_item_id)) next.delete(item.reconciliation_item_id);
                                else next.add(item.reconciliation_item_id);
                                return next;
                              })
                            }
                          >
                            <ChevronRight
                              className={`size-4 transition-transform duration-150 motion-reduce:transition-none ${expanded ? "rotate-90" : ""}`}
                              strokeWidth={1.75}
                              aria-hidden="true"
                            />
                          </button>
                        </TableCell>
                        <TableCell className="font-medium text-text-primary">{itemPatientName(item)}</TableCell>
                        <TableCell className="tabular-nums">{formatPeriod(item.service_period_start, item.service_period_end, "—")}</TableCell>
                        <TableCell className="max-w-52 whitespace-normal">{reasonLabels[item.reason_code] || item.reason_code}</TableCell>
                        <TableCell className="text-right font-medium tabular-nums">{euroFromCents(item.amount_cents)}</TableCell>
                        <TableCell className="text-right whitespace-nowrap tabular-nums">
                          {balance2026(item) == null ? <span className="text-text-secondary">—</span> : euroFromAmount(balance2026(item))}
                        </TableCell>
                        <TableCell>
                          <div className="flex flex-wrap gap-2">
                            {isOpen && item.match_status !== "matched" && (
                              <Button size="sm" variant="outline" onClick={() => setSelectedItem(item)}>
                                Zuordnen
                                <span className="sr-only">: {itemPatientName(item)}</span>
                              </Button>
                            )}
                            {item.match_status === "matched" && isOpen && (
                              item.already_invoiced ? (
                                <StatusBadge tone="warning" title="Für diese Leistung ist bereits eine Rechnung ausgestellt. Bestätigen ist deshalb nicht möglich; schließen Sie die Absetzung ohne Rechnung ab und informieren Sie Frau Jung.">
                                  Bereits fakturiert
                                </StatusBadge>
                              ) : (
                                <Button size="sm" onClick={() => setConfirmationTarget(item)}>
                                  Bestätigen
                                  <span className="sr-only">: {itemPatientName(item)}</span>
                                </Button>
                              )
                            )}
                            {isOpen && (
                              <Button size="sm" variant="ghost" onClick={() => { setDismissTarget(item); setDismissReason(""); }}>
                                Ohne Rechnung abschließen
                                <span className="sr-only">: {itemPatientName(item)}</span>
                              </Button>
                            )}
                          </div>
                        </TableCell>
                      </TableRow>
                      {expanded && (
                        <ReconciliationItemDetailRow reconciliationItemId={item.reconciliation_item_id} colSpan={7} balance2026={balance2026(item)} />
                      )}
                    </Fragment>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
      )}

      {!eligibleFailed && (
      <Card id="freigegeben" className="scroll-mt-20 lg:scroll-mt-8">
        <CardHeader><CardTitle>Für Privatrechnung freigegeben{eligibleQuery.data ? ` (${eligibleQuery.data.length})` : ""}</CardTitle></CardHeader>
        <CardContent className="flex flex-col gap-3">
          {issuedInvoice && (
            <Alert variant="success" role="status">
              <CircleCheck aria-hidden="true" />
              <AlertDescription className="flex flex-wrap items-center gap-x-3 gap-y-2">
                <span>
                  Rechnung {issuedInvoice.number ?? ""} für {issuedInvoice.name || "den Patienten"} ausgestellt.
                </span>
                <Button
                  variant="outline"
                  size="sm"
                  className="text-text-primary"
                  disabled={downloadMutation.isPending}
                  onClick={() => downloadMutation.mutate({ billingDetailId: issuedInvoice.billingDetailId, number: issuedInvoice.number })}
                >
                  {downloadMutation.isPending ? <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> : <Download strokeWidth={1.75} aria-hidden="true" />}
                  PDF herunterladen
                </Button>
              </AlertDescription>
            </Alert>
          )}
          {!eligibleQuery.data ? <ListSkeleton label="Freigegebene Privatanteile werden geladen …" /> : eligibleQuery.data.length === 0 ? <EmptyState variant="inline" icon={CircleCheck} title="Keine bestätigten Privatanteile offen." /> : (
            <Table><TableHeader><TableRow><TableHead>Patient</TableHead><TableHead>Leistungszeitraum</TableHead><TableHead className="text-right">Leistungsmonat</TableHead><TableHead className="text-right">Rechnungsbetrag</TableHead><TableHead>Rechnungsstatus</TableHead><TableHead>Aktion</TableHead></TableRow></TableHeader><TableBody>
              {(eligibleQuery.data || []).map((invoice) => <TableRow key={invoice.billing_detail_id}><TableCell className="font-medium">{displayName(invoice.patient_name) || "—"}</TableCell><TableCell className="tabular-nums">{formatPeriod(invoice.period_start_date, invoice.period_end_date, "—")}</TableCell><TableCell className="text-right tabular-nums">{formatBillingMonth(invoice.service_month, "short", "—")}</TableCell><TableCell className="text-right tabular-nums">{formatEuro(invoice.patient_pays ?? invoice.confirmed_amount_owed)}</TableCell><TableCell><StatusBadge status={billingStatus(invoice.billing_status ?? "invoice_needed", invoice.invoice_number, invoice.pdf_state)} /></TableCell><TableCell><Button size="sm" disabled={issueMutation.isPending} onClick={() => setIssueTarget(invoice)}>{issueMutation.isPending && issueMutation.variables?.billing_detail_id === invoice.billing_detail_id && <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden="true" />} Rechnung ausstellen<span className="sr-only">: {displayName(invoice.patient_name)}</span></Button></TableCell></TableRow>)}
            </TableBody></Table>
          )}
        </CardContent>
      </Card>
      )}

      <AssignDialog item={selectedItem} onOpenChange={(open) => !open && setSelectedItem(null)} onAssigned={refresh} />

      <AlertDialog open={!!confirmationTarget} onOpenChange={(open) => !open && setConfirmationTarget(null)}>
        <AlertDialogContent initialFocus={confirmCancelRef}>
          {confirmationTarget && (
            <AlertDialogHeader>
              <AlertDialogTitle>{confirmTexts(confirmationTarget).title}</AlertDialogTitle>
              <AlertDialogDescription>{confirmTexts(confirmationTarget).body}</AlertDialogDescription>
            </AlertDialogHeader>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel ref={confirmCancelRef}>Abbrechen</AlertDialogCancel>
            <AlertDialogAction disabled={confirmMutation.isPending} onClick={() => confirmationTarget && confirmMutation.mutate(confirmationTarget)}>
              {confirmMutation.isPending && <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden="true" />}
              Ja, Privatanteil bestätigen
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={!!dismissTarget} onOpenChange={(open) => !open && setDismissTarget(null)}>
        <AlertDialogContent>
          {dismissTarget && (
            <AlertDialogHeader>
              <AlertDialogTitle>{dismissTexts(dismissTarget).title}</AlertDialogTitle>
              <AlertDialogDescription>{dismissTexts(dismissTarget).body}</AlertDialogDescription>
            </AlertDialogHeader>
          )}
          <div className="flex flex-col gap-2">
            <Label htmlFor="dismiss-reason">Grund</Label>
            <Input
              id="dismiss-reason"
              value={dismissReason}
              onChange={(event) => setDismissReason(event.target.value)}
              placeholder="z. B. bereits mit der Kasse geklärt"
              aria-describedby="dismiss-reason-hint"
            />
            <p id="dismiss-reason-hint" className="text-label text-text-secondary">Pflichtfeld. Der Grund bleibt in der Historie sichtbar.</p>
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel>Abbrechen</AlertDialogCancel>
            <AlertDialogAction
              disabled={!dismissReason.trim() || dismissMutation.isPending}
              onClick={() => dismissTarget && dismissMutation.mutate({ item: dismissTarget, reason: dismissReason.trim() })}
            >
              {dismissMutation.isPending && <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden="true" />}
              Ohne Rechnung abschließen
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={!!issueTarget} onOpenChange={(open) => !open && !issueMutation.isPending && setIssueTarget(null)}>
        <AlertDialogContent initialFocus={issueCancelRef}>
          {issueTarget && (
            <AlertDialogHeader>
              <AlertDialogTitle>{issueEntlastungTexts(issueTarget.patient_name, issueTarget.patient_pays ?? issueTarget.confirmed_amount_owed).title}</AlertDialogTitle>
              <AlertDialogDescription>{issueEntlastungTexts(issueTarget.patient_name, issueTarget.patient_pays ?? issueTarget.confirmed_amount_owed).body}</AlertDialogDescription>
            </AlertDialogHeader>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel ref={issueCancelRef} disabled={issueMutation.isPending}>Abbrechen</AlertDialogCancel>
            <AlertDialogAction disabled={issueMutation.isPending} onClick={() => issueTarget && issueMutation.mutate(issueTarget)}>
              {issueMutation.isPending && <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden="true" />}
              Rechnung ausstellen
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

export default function RzhAbgleichPage() {
  // useSearchParams needs a Suspense boundary for the static build.
  return (
    <Suspense fallback={null}>
      <RzhAbgleich />
    </Suspense>
  );
}
