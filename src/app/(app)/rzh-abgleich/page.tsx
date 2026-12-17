"use client";

import { Fragment, useMemo, useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronRight, CircleCheck, FileUp, Loader2, ShieldAlert, ShieldCheck, TriangleAlert } from "lucide-react";
import { toast } from "@/lib/toast";
import {
  confirmReconciliationPrivateAmountAPI,
  dismissReconciliationItemAPI,
  getEligibleReconciliationInvoicesAPI,
  getReconciliationItemDetailAPI,
  issueEligibleReconciliationInvoiceAPI,
  listReconciliationBatchesAPI,
  listReconciliationItemsAPI,
  manuallyMatchReconciliationItemAPI,
  parseReconciliationSourceAPI,
  registerReconciliationSourceAPI,
  retryReconciliationMatchingAPI,
  uploadPdfAPI,
  type ReconciliationBatch,
  type ReconciliationItem,
} from "@/lib/api";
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
import { PageHeader } from "@/components/ui/page-header";
import { EmptyState } from "@/components/ui/empty-state";
import { RECONCILIATION_STATUS, RZH_STATUS, StatusBadge, billingStatus, statusFor } from "@/components/ui/status-badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatBillingMonth, formatEuro, formatPeriod } from "@/lib/format";
import { cn } from "@/lib/utils";

// Keys must match the backend's reason_code values (app/rzh_reconciliation.py)
// exactly, including case -- they are uppercase constants, not slugs.
const reasonLabels: Record<string, string> = {
  ENTITLEMENT_EXHAUSTED: "Jahresbetrag ausgeschöpft",
  ENTITLEMENT_MONTHLY_MAX_EXCEEDED: "Monatslimit überschritten",
  NONPAYMENT_COLLECTION: "Nichtzahlung/Mahnung",
  LATE_PAYMENT_CREDIT: "Gutschrift",
  DIRECT_PAYMENT: "Direktzahlung",
  DUPLICATE_BILLING: "Doppelabrechnung",
  MISSING_AUTHORIZATION: "Genehmigung fehlt",
  MEMBERSHIP_NOT_ACTIVE: "Nicht versichert",
  OTHER_MANUAL_REVIEW: "Manuelle Prüfung",
};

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
    return batch.manual_review_count ? <>{batch.manual_review_count} manuelle Prüfungen</> : <>—</>;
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

function ReconciliationItemDetailRow({ reconciliationItemId, colSpan }: { reconciliationItemId: string; colSpan: number }) {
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
                {detailQuery.data.correction.source_file_name ? ` · ${detailQuery.data.correction.source_file_name}` : ""}
              </p>
              <dl>
                <DetailField label="Patient (lt. PDF)" value={detailQuery.data.correction.patient_name_raw} />
                <DetailField label="Versichertennummer" value={detailQuery.data.correction.insurance_number} />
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
                <DetailField label="Grund (Klassifikation)" value={reasonLabels[detailQuery.data.correction.reason_code] || detailQuery.data.correction.reason_code} />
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
                  <DetailField label="Versichertennummer" value={detailQuery.data.claim.insurance_number} />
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
                    label="Von Kasse übernommen"
                    value={detailQuery.data.claim.sum_covered != null ? new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR" }).format(detailQuery.data.claim.sum_covered) : null}
                  />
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
                    label="Abgleichsstatus"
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

export default function RzhAbgleichPage() {
  const queryClient = useQueryClient();
  const [selectedItem, setSelectedItem] = useState<ReconciliationItem | null>(null);
  const [careEventId, setCareEventId] = useState("");
  const [confirmationTarget, setConfirmationTarget] = useState<ReconciliationItem | null>(null);
  const [statementFile, setStatementFile] = useState<File | null>(null);
  const [expandedItemIds, setExpandedItemIds] = useState<Set<string>>(new Set());
  const [dismissTarget, setDismissTarget] = useState<ReconciliationItem | null>(null);
  const [dismissReason, setDismissReason] = useState("");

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

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ["rzh-reconciliation-items"] });
    queryClient.invalidateQueries({ queryKey: ["rzh-eligible-invoices"] });
    queryClient.invalidateQueries({ queryKey: ["rzh-reconciliation-batches"] });
  };
  const matchMutation = useMutation({
    mutationFn: ({ itemId, eventId }: { itemId: string; eventId: string }) => manuallyMatchReconciliationItemAPI(itemId, eventId),
    onSuccess: () => {
      toast.success("Prüffall zugeordnet. Es wurden keine finanziellen Änderungen vorgenommen.");
      setSelectedItem(null);
      setCareEventId("");
      refresh();
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "Zuordnung fehlgeschlagen"),
  });
  const confirmMutation = useMutation({
    mutationFn: confirmReconciliationPrivateAmountAPI,
    onSuccess: (result) => {
      toast.success(`Privatanteil von ${euroFromCents(Math.round(result.confirmed_amount_owed * 100))} bestätigt.`);
      setConfirmationTarget(null);
      refresh();
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "Bestätigung fehlgeschlagen"),
  });
  const dismissMutation = useMutation({
    mutationFn: ({ itemId, reason }: { itemId: string; reason: string }) => dismissReconciliationItemAPI(itemId, reason),
    onSuccess: () => {
      toast.success("Prüffall ohne Aktion abgeschlossen.");
      setDismissTarget(null);
      setDismissReason("");
      refresh();
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "Abschließen fehlgeschlagen"),
  });
  const issueMutation = useMutation({
    mutationFn: issueEligibleReconciliationInvoiceAPI,
    onSuccess: (result) => {
      toast.success(result.status === "already_generated" ? "Die Rechnung wurde bereits erstellt." : `Rechnung ${result.invoice_number ?? ""} erstellt.`);
      refresh();
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "Rechnung konnte nicht erstellt werden"),
  });
  const statementMutation = useMutation({
    mutationFn: async (file: File) => {
      const upload = await uploadPdfAPI(file);
      await registerReconciliationSourceAPI(upload.filename);
      return parseReconciliationSourceAPI(upload.filename);
    },
    onSuccess: (result) => {
      const message = `${result.parsed_items} Prüffälle erfasst, ${result.matched_items} automatisch zugeordnet`;
      if (result.manual_review_items) {
        toast.warning(
          `${message}; ${result.manual_review_items} ${result.manual_review_items === 1 ? "Eintrag" : "Einträge"} bitte im PDF prüfen.`
        );
      } else {
        toast.success(`${message}. Es wurden keine finanziellen Änderungen vorgenommen.`);
      }
      setStatementFile(null);
      refresh();
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "RZH-Abrechnung konnte nicht verarbeitet werden"),
  });
  const retryMatchingMutation = useMutation({
    mutationFn: retryReconciliationMatchingAPI,
    onSuccess: (result) => {
      toast.success(`${result.newly_matched} Prüffälle neu zugeordnet; ${result.still_unresolved} weiter offen.`);
      refresh();
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "Erneute Zuordnung fehlgeschlagen"),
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
      <PageHeader
        title="RZH-Abgleich"
        description="Absetzungen zuerst belegen und prüfen. Bestätigungen ändern nur den einzelnen Privatanteil; der Jahresledger bleibt unverändert."
        actions={
          <>
            <Button variant="outline" onClick={() => retryMatchingMutation.mutate()} disabled={retryMatchingMutation.isPending}>
              {retryMatchingMutation.isPending && <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden="true" />}
              Zuordnung erneut prüfen
            </Button>
            <Button variant="outline" onClick={() => { itemsQuery.refetch(); eligibleQuery.refetch(); batchesQuery.refetch(); }} disabled={itemsQuery.isFetching}>
              {itemsQuery.isFetching && <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden="true" />}
              Aktualisieren
            </Button>
          </>
        }
      />

      <Alert variant="warning">
        <ShieldAlert strokeWidth={1.75} aria-hidden="true" />
        <AlertTitle>Kontrollierter Ablauf</AlertTitle>
        <AlertDescription>Bestätigungen setzen nur den Privatanteil dieses einzelnen Prüffalls fest – sie erstellen keine Rechnung.</AlertDescription>
      </Alert>

      <Card>
        <CardHeader><CardTitle>RZH-Abrechnung als Nachweis erfassen</CardTitle></CardHeader>
        <CardContent className="flex flex-col gap-3 sm:flex-row sm:items-end">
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
            <p className="text-label text-text-secondary">Die Datei wird registriert und nur als RZH-Nachweis ausgewertet. Sie erzeugt keine Pflegeereignisse oder Rechnungen.</p>
          </div>
          <Button disabled={!statementFile || statementMutation.isPending} onClick={() => statementFile && statementMutation.mutate(statementFile)}>
            {statementMutation.isPending ? <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> : <FileUp strokeWidth={1.75} aria-hidden="true" />}
            Hochladen und prüfen
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Erfasste RZH-Quellen ({(batchesQuery.data || []).length})</CardTitle></CardHeader>
        <CardContent>
          {batchesQuery.error && (batchesQuery.data || []).length === 0 ? <p className="py-2 text-table text-text-secondary">Die RZH-Quellen konnten nicht geladen werden. Bitte versuchen Sie es mit „Aktualisieren“ erneut.</p> : (batchesQuery.data || []).length === 0 ? <EmptyState variant="inline" icon={ShieldCheck} title="Noch keine RZH-Quelle erfasst." description="Laden Sie oben die RZH-Abrechnung des Monats hoch." /> : (
            <Table><TableHeader><TableRow><TableHead>Datei</TableHead><TableHead>Auswertung</TableHead><TableHead className="text-right">Prüffälle</TableHead><TableHead className="text-right">Zugeordnet</TableHead><TableHead>Hinweise</TableHead></TableRow></TableHeader><TableBody>
              {(batchesQuery.data || []).map((batch) => <TableRow key={batch.batch_id}><TableCell className="max-w-72 truncate" title={batch.source_file_name}>{batch.source_file_name}</TableCell><TableCell><StatusBadge status={statusFor(RZH_STATUS.parse_status, batch.parse_status === "parsed" || batch.parse_status === "incomplete" ? batch.parse_status : "registered")} /></TableCell><TableCell className="text-right tabular-nums">{batch.item_count}</TableCell><TableCell className="text-right tabular-nums">{batch.matched_count}</TableCell><TableCell className="max-w-80 whitespace-normal text-label text-text-secondary"><BatchHints batch={batch} /></TableCell></TableRow>)}
            </TableBody></Table>
          )}
        </CardContent>
      </Card>

      {itemsQuery.error && (
        <Alert variant="destructive"><TriangleAlert strokeWidth={1.75} aria-hidden="true" /><AlertTitle>Prüffälle konnten nicht geladen werden.</AlertTitle><AlertDescription>Bitte prüfen Sie die Serververbindung und laden Sie die Seite mit „Aktualisieren“ erneut.</AlertDescription></Alert>
      )}

      {agedReviewCount > 0 && (
        <Alert variant="warning"><TriangleAlert strokeWidth={1.75} aria-hidden="true" /><AlertTitle>Nachverfolgung erforderlich</AlertTitle><AlertDescription>{agedReviewCount} offene RZH-Prüffälle sind seit mindestens sieben Tagen ungeklärt. Nach neuen Importen zuerst „Zuordnung erneut prüfen“ ausführen, anschließend manuell zuordnen oder fachlich bewerten.</AlertDescription></Alert>
      )}

      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-3">
          <CardTitle>Absetzungen zur Prüfung ({reviewCount})</CardTitle>
          {itemsQuery.isLoading && (
            <span className="flex items-center gap-2 text-label text-text-secondary" role="status">
              <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
              Wird geladen…
            </span>
          )}
        </CardHeader>
        <CardContent>
          {itemsQuery.error && sortedReviewItems.length === 0 ? (
            // Never an all-clear when the list could not be loaded (the error alert above explains).
            <p className="py-2 text-table text-text-secondary">Die Absetzungen konnten nicht geladen werden.</p>
          ) : !itemsQuery.isLoading && sortedReviewItems.length === 0 ? (
            <EmptyState variant="inline" icon={CircleCheck} title="Keine Absetzungen zu prüfen." />
          ) : (
            <Table>
              <TableHeader><TableRow><TableHead className="w-8" /><TableHead>Patient</TableHead><TableHead>Zeitraum</TableHead><TableHead>Grund</TableHead><TableHead className="text-right">Betrag</TableHead><TableHead className="text-right">Verfügbar / gedeckt</TableHead><TableHead>Aktion</TableHead></TableRow></TableHeader>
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
                        <TableCell className="font-medium text-text-primary">{item.patient_name || item.patient_name_raw || "—"}</TableCell>
                        <TableCell className="tabular-nums">{formatPeriod(item.service_period_start, item.service_period_end, "—")}</TableCell>
                        <TableCell className="max-w-52 whitespace-normal">{reasonLabels[item.reason_code] || item.reason_code}</TableCell>
                        <TableCell className="text-right font-medium tabular-nums">{euroFromCents(item.amount_cents)}</TableCell>
                        <TableCell className="text-right whitespace-nowrap tabular-nums">
                          {item.entlastung_available_before == null ? (
                            <span className="text-text-secondary">—</span>
                          ) : (
                            <>
                              <span className="font-medium">{euroFromAmount(item.entlastung_available_before)}</span>
                              {" / "}
                              <span className="text-text-secondary">{euroFromAmount(item.entlastung_reference_covered)}</span>
                            </>
                          )}
                        </TableCell>
                        <TableCell>
                          <div className="flex flex-wrap gap-2">
                            {isOpen && item.match_status !== "matched" && (
                              <Button size="sm" variant="outline" onClick={() => { setSelectedItem(item); setCareEventId(item.matched_care_event_id || item.candidate_care_event_ids?.[0] || ""); }}>
                                Zuordnen
                              </Button>
                            )}
                            {item.match_status === "matched" && isOpen && (
                              item.already_invoiced ? (
                                <StatusBadge tone="warning" title="Für diese Leistung existiert bereits eine ausgestellte/bezahlte Rechnung. Bestätigen ist gesperrt, da dies die Rechnung nicht rückwirkend ändert -- eine manuelle Korrekturbuchung ist nötig.">
                                  Bereits fakturiert
                                </StatusBadge>
                              ) : (
                                <Button size="sm" onClick={() => setConfirmationTarget(item)}>Bestätigen</Button>
                              )
                            )}
                            {isOpen && (
                              <Button size="sm" variant="ghost" onClick={() => { setDismissTarget(item); setDismissReason(""); }}>
                                Ohne Aktion abschließen
                              </Button>
                            )}
                          </div>
                        </TableCell>
                      </TableRow>
                      {expanded && (
                        <ReconciliationItemDetailRow reconciliationItemId={item.reconciliation_item_id} colSpan={7} />
                      )}
                    </Fragment>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Für Privatrechnung freigegeben ({(eligibleQuery.data || []).length})</CardTitle></CardHeader>
        <CardContent>
          {eligibleQuery.error && (eligibleQuery.data || []).length === 0 ? <p className="py-2 text-table text-text-secondary">Die freigegebenen Privatanteile konnten nicht geladen werden. Bitte versuchen Sie es mit „Aktualisieren“ erneut.</p> : (eligibleQuery.data || []).length === 0 ? <EmptyState variant="inline" icon={CircleCheck} title="Keine bestätigten Privatanteile offen." /> : (
            <Table><TableHeader><TableRow><TableHead>Patient</TableHead><TableHead>Leistungszeitraum</TableHead><TableHead className="text-right">Leistungsmonat</TableHead><TableHead className="text-right">Rechnungsbetrag</TableHead><TableHead>Rechnungsstatus</TableHead><TableHead>Aktion</TableHead></TableRow></TableHeader><TableBody>
              {(eligibleQuery.data || []).map((invoice) => <TableRow key={invoice.billing_detail_id}><TableCell className="font-medium">{invoice.patient_name || "—"}</TableCell><TableCell className="tabular-nums">{formatPeriod(invoice.period_start_date, invoice.period_end_date, "—")}</TableCell><TableCell className="text-right tabular-nums">{formatBillingMonth(invoice.service_month, "short", "—")}</TableCell><TableCell className="text-right tabular-nums">{formatEuro(invoice.patient_pays ?? invoice.confirmed_amount_owed)}</TableCell><TableCell><StatusBadge status={billingStatus(invoice.billing_status ?? "invoice_needed", invoice.invoice_number, invoice.pdf_state)} /></TableCell><TableCell><Button size="sm" disabled={issueMutation.isPending} onClick={() => issueMutation.mutate(invoice.billing_detail_id)}>{issueMutation.isPending && <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden="true" />} Rechnung erstellen</Button></TableCell></TableRow>)}
            </TableBody></Table>
          )}
        </CardContent>
      </Card>

      <AlertDialog open={!!selectedItem} onOpenChange={(open) => !open && setSelectedItem(null)}>
        <AlertDialogContent>
          <AlertDialogHeader><AlertDialogTitle>Prüffall manuell zuordnen</AlertDialogTitle><AlertDialogDescription>Nur eine fachlich geprüfte Entlastungsleistung 4064 auswählen. Diese Aktion verändert keine Beträge.</AlertDialogDescription></AlertDialogHeader>
          <Input value={careEventId} onChange={(event) => setCareEventId(event.target.value)} placeholder="Care-Event-ID" aria-label="Care-Event-ID" />
          {selectedItem?.candidate_care_event_ids?.length ? <p className="text-label text-text-secondary">Vorschläge: {selectedItem.candidate_care_event_ids.join(", ")}</p> : null}
          <AlertDialogFooter><AlertDialogCancel>Abbrechen</AlertDialogCancel><AlertDialogAction disabled={!careEventId.trim() || matchMutation.isPending} onClick={() => selectedItem && matchMutation.mutate({ itemId: selectedItem.reconciliation_item_id, eventId: careEventId.trim() })}>{matchMutation.isPending && <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden="true" />} Zuordnung speichern</AlertDialogAction></AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={!!confirmationTarget} onOpenChange={(open) => !open && setConfirmationTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader><AlertDialogTitle>Privatanteil verbindlich bestätigen?</AlertDialogTitle><AlertDialogDescription>Dies setzt den durch RZH belegten Privatanteil für diesen einzelnen Prüffall frei. Es erstellt keine Rechnung und verändert den Jahresledger nicht.</AlertDialogDescription></AlertDialogHeader>
          <p className="text-table font-medium tabular-nums">Absetzung: {confirmationTarget ? euroFromCents(confirmationTarget.amount_cents) : "—"}</p>
          <AlertDialogFooter><AlertDialogCancel>Abbrechen</AlertDialogCancel><AlertDialogAction disabled={confirmMutation.isPending} onClick={() => confirmationTarget && confirmMutation.mutate(confirmationTarget.reconciliation_item_id)}>{confirmMutation.isPending && <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden="true" />} Bestätigen</AlertDialogAction></AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={!!dismissTarget} onOpenChange={(open) => !open && setDismissTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Prüffall ohne Aktion abschließen?</AlertDialogTitle>
            <AlertDialogDescription>
              Markiert diesen Prüffall als erledigt, ohne einen Privatanteil zu bestätigen oder eine Rechnung zu erstellen. Der Fall bleibt sichtbar und in der Historie nachvollziehbar; es ändert sich nichts an Ledger, Rechnung oder Zuordnung.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <p className="text-table font-medium tabular-nums">Absetzung: {dismissTarget ? euroFromCents(dismissTarget.amount_cents) : "—"}</p>
          <Input value={dismissReason} onChange={(event) => setDismissReason(event.target.value)} placeholder="Grund (Pflichtfeld, z. B. „bereits fakturiert, manuelle Korrektur“)" aria-label="Grund" />
          <AlertDialogFooter>
            <AlertDialogCancel>Abbrechen</AlertDialogCancel>
            <AlertDialogAction
              disabled={!dismissReason.trim() || dismissMutation.isPending}
              onClick={() => dismissTarget && dismissMutation.mutate({ itemId: dismissTarget.reconciliation_item_id, reason: dismissReason.trim() })}
            >
              {dismissMutation.isPending && <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden="true" />} Abschließen
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

    </div>
  );
}
