"use client";

import { Fragment, useMemo, useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, ChevronRight, FileUp, Loader2, ShieldAlert, TriangleAlert } from "lucide-react";
import { toast } from "sonner";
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
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { PageHeader } from "@/components/ui/page-header";
import { StatusBadge } from "@/components/ui/status-badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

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
        <p key={warning} className="text-amber-700 dark:text-amber-400">{batchWarningLabels[warning] ?? warning}</p>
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
    <div className="flex justify-between gap-4 py-1 text-sm">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="text-right font-medium">{value ?? "—"}</dd>
    </div>
  );
}

function ReconciliationItemDetailRow({ reconciliationItemId, colSpan }: { reconciliationItemId: string; colSpan: number }) {
  const detailQuery = useQuery({
    queryKey: ["rzh-reconciliation-item-detail", reconciliationItemId],
    queryFn: () => getReconciliationItemDetailAPI(reconciliationItemId),
  });

  return (
    <TableRow className="bg-muted/30 hover:bg-muted/30">
      <TableCell colSpan={colSpan} className="p-0">
        {detailQuery.isLoading ? (
          <div className="flex items-center gap-2 p-4 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" /> Details werden geladen…
          </div>
        ) : detailQuery.data ? (
          <div className="grid grid-cols-1 gap-4 p-4 md:grid-cols-2">
            <div className="rounded-md border bg-background p-3">
              <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Korrektur laut RZH-Abrechnung
                {detailQuery.data.correction.source_file_name ? ` · ${detailQuery.data.correction.source_file_name}` : ""}
              </p>
              <dl>
                <DetailField label="Patient (lt. PDF)" value={detailQuery.data.correction.patient_name_raw} />
                <DetailField label="Versichertennummer" value={detailQuery.data.correction.insurance_number} />
                <DetailField label="Pflegekonto" value={detailQuery.data.correction.care_account} />
                <DetailField
                  label="Pflegezeitraum"
                  value={
                    detailQuery.data.correction.service_period_start || detailQuery.data.correction.service_period_end
                      ? `${detailQuery.data.correction.service_period_start || "—"} – ${detailQuery.data.correction.service_period_end || "—"}`
                      : null
                  }
                />
                <DetailField label="RZH-Vorgangsnummer" value={detailQuery.data.correction.rzh_transaction_number} />
                <DetailField label="Urspr. Rechnung" value={detailQuery.data.correction.original_invoice_number} />
                <DetailField label="Betrag" value={euroFromCents(detailQuery.data.correction.amount_cents)} />
                <DetailField label="Grund (Klassifikation)" value={reasonLabels[detailQuery.data.correction.reason_code] || detailQuery.data.correction.reason_code} />
              </dl>
              {detailQuery.data.correction.reason_raw && (
                <p className="mt-2 border-t pt-2 text-xs text-muted-foreground">
                  Begründung (Originaltext): <span className="italic">„{detailQuery.data.correction.reason_raw}“</span>
                </p>
              )}
            </div>
            <div className="rounded-md border bg-background p-3">
              <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Zugeordnete Leistung</p>
              {detailQuery.data.claim ? (
                <dl>
                  <DetailField label="Patient" value={detailQuery.data.claim.patient_name} />
                  <DetailField label="Versichertennummer" value={detailQuery.data.claim.insurance_number} />
                  <DetailField label="Abrechnungsmonat" value={detailQuery.data.claim.invoicing_month} />
                  <DetailField
                    label="Pflegezeitraum"
                    value={`${detailQuery.data.claim.period_start_date || "—"} – ${detailQuery.data.claim.period_end_date || "—"}`}
                  />
                  <DetailField
                    label="Ursprünglich abgerechnet"
                    value={detailQuery.data.claim.sum_total != null ? new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR" }).format(detailQuery.data.claim.sum_total) : null}
                  />
                  <DetailField
                    label="Von Kasse übernommen"
                    value={detailQuery.data.claim.sum_covered != null ? new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR" }).format(detailQuery.data.claim.sum_covered) : null}
                  />
                  <DetailField
                    label="Privatanteil (aktuell)"
                    value={detailQuery.data.claim.amount_owed != null ? new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR" }).format(detailQuery.data.claim.amount_owed) : null}
                  />
                  <DetailField label="Rechnungsstatus" value={detailQuery.data.claim.billing_status} />
                  <DetailField label="Abgleichsstatus" value={detailQuery.data.claim.reconciliation_status} />
                </dl>
              ) : (
                <p className="text-sm text-muted-foreground">Noch keiner Leistung zugeordnet.</p>
              )}
            </div>
          </div>
        ) : (
          <p className="p-4 text-sm text-muted-foreground">Details konnten nicht geladen werden.</p>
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
        toast.warning(`${message}; ${result.manual_review_items} Eintrag/Einträge bitte im PDF prüfen.`);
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
    <div className="flex max-w-7xl flex-col gap-6">
      <PageHeader
        title="RZH-Abgleich"
        description="Absetzungen zuerst belegen und prüfen. Bestätigungen ändern nur den einzelnen Privatanteil; der Jahresledger bleibt unverändert."
        actions={
          <>
            <Button variant="outline" onClick={() => retryMatchingMutation.mutate()} disabled={retryMatchingMutation.isPending}>
              {retryMatchingMutation.isPending && <Loader2 className="animate-spin" />}
              Zuordnung erneut prüfen
            </Button>
            <Button variant="outline" onClick={() => { itemsQuery.refetch(); eligibleQuery.refetch(); batchesQuery.refetch(); }} disabled={itemsQuery.isFetching}>
              {itemsQuery.isFetching && <Loader2 className="animate-spin" />}
              Aktualisieren
            </Button>
          </>
        }
      />

      <Alert variant="warning">
        <ShieldAlert />
        <AlertTitle>Kontrollierter Ablauf</AlertTitle>
        <AlertDescription>Bestätigungen setzen nur den Privatanteil dieses einzelnen Prüffalls fest -- sie erstellen keine Rechnung.</AlertDescription>
      </Alert>

      <Card>
        <CardHeader><CardTitle className="text-base">RZH-Abrechnung als Nachweis erfassen</CardTitle></CardHeader>
        <CardContent className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <div className="flex flex-1 flex-col gap-2">
            <label htmlFor="rzh-statement" className="text-sm font-medium">PDF-Abrechnung</label>
            <Input id="rzh-statement" type="file" accept="application/pdf,.pdf" onChange={(event) => setStatementFile(event.target.files?.[0] || null)} />
            <p className="text-xs text-muted-foreground">Die Datei wird registriert und nur als RZH-Nachweis ausgewertet. Sie erzeugt keine Pflegeereignisse oder Rechnungen.</p>
          </div>
          <Button disabled={!statementFile || statementMutation.isPending} onClick={() => statementFile && statementMutation.mutate(statementFile)}>
            {statementMutation.isPending ? <Loader2 className="animate-spin" /> : <FileUp />}
            Hochladen und prüfen
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle className="text-base">Erfasste RZH-Quellen ({(batchesQuery.data || []).length})</CardTitle></CardHeader>
        <CardContent>
          {(batchesQuery.data || []).length === 0 ? <p className="text-sm text-muted-foreground">Noch keine RZH-Quelle registriert.</p> : (
            <Table><TableHeader><TableRow><TableHead>Datei</TableHead><TableHead>Auswertung</TableHead><TableHead>Prüffälle</TableHead><TableHead>Zuordnung</TableHead><TableHead>Hinweise</TableHead></TableRow></TableHeader><TableBody>
              {(batchesQuery.data || []).map((batch) => <TableRow key={batch.batch_id}><TableCell className="max-w-72 truncate" title={batch.source_file_name}>{batch.source_file_name}</TableCell><TableCell><StatusBadge tone={batch.parse_status === "parsed" ? "success" : batch.parse_status === "incomplete" ? "warning" : "neutral"}>{batch.parse_status === "parsed" ? "Ausgewertet" : batch.parse_status === "incomplete" ? "Manuell prüfen" : "Registriert"}</StatusBadge></TableCell><TableCell>{batch.item_count}</TableCell><TableCell>{batch.matched_count}</TableCell><TableCell className="max-w-80 whitespace-normal text-xs text-muted-foreground"><BatchHints batch={batch} /></TableCell></TableRow>)}
            </TableBody></Table>
          )}
        </CardContent>
      </Card>

      {itemsQuery.error && (
        <Alert variant="destructive"><TriangleAlert /><AlertTitle>Prüffälle nicht verfügbar</AlertTitle><AlertDescription>Bitte Serververbindung prüfen und erneut laden.</AlertDescription></Alert>
      )}

      {agedReviewCount > 0 && (
        <Alert variant="warning"><TriangleAlert /><AlertTitle>Nachverfolgung erforderlich</AlertTitle><AlertDescription>{agedReviewCount} offene RZH-Prüffälle sind seit mindestens sieben Tagen ungeklärt. Nach neuen Importen zuerst „Zuordnung erneut prüfen“ ausführen, anschließend manuell zuordnen oder fachlich bewerten.</AlertDescription></Alert>
      )}

      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-3">
          <CardTitle className="text-base">Absetzungen zur Prüfung ({reviewCount})</CardTitle>
          {itemsQuery.isLoading && <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />}
        </CardHeader>
        <CardContent>
          {!itemsQuery.isLoading && sortedReviewItems.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">Noch keine RZH-Absetzungen importiert.</p>
          ) : (
            <Table>
              <TableHeader><TableRow><TableHead className="w-8" /><TableHead>Patient</TableHead><TableHead>Zeitraum</TableHead><TableHead>Grund</TableHead><TableHead>Betrag</TableHead><TableHead>Verfügbar / gedeckt</TableHead><TableHead>Aktion</TableHead></TableRow></TableHeader>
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
                            className="flex h-6 w-6 items-center justify-center rounded hover:bg-muted"
                            onClick={() =>
                              setExpandedItemIds((ids) => {
                                const next = new Set(ids);
                                if (next.has(item.reconciliation_item_id)) next.delete(item.reconciliation_item_id);
                                else next.add(item.reconciliation_item_id);
                                return next;
                              })
                            }
                          >
                            {expanded ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                          </button>
                        </TableCell>
                        <TableCell className="max-w-40 truncate">{item.patient_name || item.patient_name_raw || "—"}</TableCell>
                        <TableCell>{item.service_period_start || "—"} – {item.service_period_end || "—"}</TableCell>
                        <TableCell className="max-w-52 whitespace-normal">{reasonLabels[item.reason_code] || item.reason_code}</TableCell>
                        <TableCell className="font-medium">{euroFromCents(item.amount_cents)}</TableCell>
                        <TableCell className="whitespace-nowrap text-sm">
                          {item.entlastung_available_before == null ? (
                            <span className="text-muted-foreground">—</span>
                          ) : (
                            <>
                              <span className="font-medium">{euroFromAmount(item.entlastung_available_before)}</span>
                              {" / "}
                              <span className="text-muted-foreground">{euroFromAmount(item.entlastung_reference_covered)}</span>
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
                                <Button size="sm" variant="gradient-orange" onClick={() => setConfirmationTarget(item)}>Bestätigen</Button>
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
        <CardHeader><CardTitle className="text-base">Für Privatrechnung freigegeben ({(eligibleQuery.data || []).length})</CardTitle></CardHeader>
        <CardContent>
          {(eligibleQuery.data || []).length === 0 ? <p className="text-sm text-muted-foreground">Keine bestätigten Privatanteile offen.</p> : (
            <Table><TableHeader><TableRow><TableHead>Patient</TableHead><TableHead>Leistungszeitraum</TableHead><TableHead>Monat</TableHead><TableHead>Privatanteil</TableHead><TableHead>Status</TableHead><TableHead>Aktion</TableHead></TableRow></TableHeader><TableBody>
              {(eligibleQuery.data || []).map((invoice) => <TableRow key={invoice.billing_detail_id}><TableCell className="font-medium">{invoice.patient_name || "—"}</TableCell><TableCell>{invoice.period_start_date} – {invoice.period_end_date}</TableCell><TableCell>{invoice.service_month}</TableCell><TableCell>{new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR" }).format(invoice.confirmed_amount_owed)}</TableCell><TableCell><StatusBadge tone="success">Bestätigt</StatusBadge></TableCell><TableCell><Button size="sm" disabled={issueMutation.isPending} onClick={() => issueMutation.mutate(invoice.billing_detail_id)}>{issueMutation.isPending && <Loader2 className="animate-spin" />} Rechnung erstellen</Button></TableCell></TableRow>)}
            </TableBody></Table>
          )}
        </CardContent>
      </Card>

      <AlertDialog open={!!selectedItem} onOpenChange={(open) => !open && setSelectedItem(null)}>
        <AlertDialogContent>
          <AlertDialogHeader><AlertDialogTitle>Prüffall manuell zuordnen</AlertDialogTitle><AlertDialogDescription>Nur eine fachlich geprüfte Entlastungsleistung 4064 auswählen. Diese Aktion verändert keine Beträge.</AlertDialogDescription></AlertDialogHeader>
          <Input value={careEventId} onChange={(event) => setCareEventId(event.target.value)} placeholder="Care-Event-ID" aria-label="Care-Event-ID" />
          {selectedItem?.candidate_care_event_ids?.length ? <p className="text-xs text-muted-foreground">Vorschläge: {selectedItem.candidate_care_event_ids.join(", ")}</p> : null}
          <AlertDialogFooter><AlertDialogCancel>Abbrechen</AlertDialogCancel><AlertDialogAction disabled={!careEventId.trim() || matchMutation.isPending} onClick={() => selectedItem && matchMutation.mutate({ itemId: selectedItem.reconciliation_item_id, eventId: careEventId.trim() })}>{matchMutation.isPending && <Loader2 className="animate-spin" />} Zuordnung speichern</AlertDialogAction></AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={!!confirmationTarget} onOpenChange={(open) => !open && setConfirmationTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader><AlertDialogTitle>Privatanteil verbindlich bestätigen?</AlertDialogTitle><AlertDialogDescription>Dies setzt den durch RZH belegten Privatanteil für diesen einzelnen Prüffall frei. Es erstellt keine Rechnung und verändert den Jahresledger nicht.</AlertDialogDescription></AlertDialogHeader>
          <p className="text-sm font-medium">Absetzung: {confirmationTarget ? euroFromCents(confirmationTarget.amount_cents) : "—"}</p>
          <AlertDialogFooter><AlertDialogCancel>Abbrechen</AlertDialogCancel><AlertDialogAction disabled={confirmMutation.isPending} onClick={() => confirmationTarget && confirmMutation.mutate(confirmationTarget.reconciliation_item_id)}>{confirmMutation.isPending && <Loader2 className="animate-spin" />} Bestätigen</AlertDialogAction></AlertDialogFooter>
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
          <p className="text-sm font-medium">Absetzung: {dismissTarget ? euroFromCents(dismissTarget.amount_cents) : "—"}</p>
          <Input value={dismissReason} onChange={(event) => setDismissReason(event.target.value)} placeholder="Grund (Pflichtfeld, z. B. „bereits fakturiert, manuelle Korrektur“)" aria-label="Grund" />
          <AlertDialogFooter>
            <AlertDialogCancel>Abbrechen</AlertDialogCancel>
            <AlertDialogAction
              disabled={!dismissReason.trim() || dismissMutation.isPending}
              onClick={() => dismissTarget && dismissMutation.mutate({ itemId: dismissTarget.reconciliation_item_id, reason: dismissReason.trim() })}
            >
              {dismissMutation.isPending && <Loader2 className="animate-spin" />} Abschließen
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

    </div>
  );
}
