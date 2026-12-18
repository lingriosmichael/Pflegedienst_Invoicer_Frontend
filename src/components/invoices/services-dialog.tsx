"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CircleAlert, Loader2, Lock, Trash2 } from "lucide-react";

import {
  ApiError,
  getBillingDetailServicesAPI,
  updateBillingDetailServicesAPI,
  type ServiceItem,
} from "@/lib/api";
import { formatEuro, formatPeriod } from "@/lib/format";
import {
  coveredProblem,
  formatQuantity,
  isValidQuantity,
  lineTotal,
  parseQuantity,
  previewAmounts,
  refreshSavedLines,
  servicesQueryKey,
} from "@/lib/services-edit";
import { toast } from "@/lib/toast";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { MoneyInput } from "@/components/ui/money-input";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

export interface ServicesDialogTarget {
  billingDetailId: string;
  patientName: string;
  /** `SGBXI`, `Entleistung`, `ServicePacket`, … */
  eventType: string;
  periodStart?: string | null;
  periodEnd?: string | null;
  /** Leistungspaket on this invoice, euros. */
  servicePacketAmount?: number;
  /** Replaces "Leistungen bearbeiten" in the title, e.g. "Korrigierte Rechnung zu Nr. 4711". */
  heading?: string;
}

/**
 * "Leistungen bearbeiten" (spec step 3; reused by "Rechnungen", Feature 2):
 * the lines of one invoice with Leistungscode, Beschreibung, Menge,
 * Einzelpreis and Summe, "Von der Kasse bezahlt" as a currency input, and
 * remove line. Adding lines is out of scope (audit §6 Q1). "Speichern" saves
 * and closes; the caller refreshes the row's amount.
 */
export function ServicesDialog({
  target,
  onOpenChange,
  onSaved,
  outdatedHint,
}: {
  target: ServicesDialogTarget | null;
  onOpenChange: (open: boolean) => void;
  onSaved: () => void;
  /** After a save that left the PDF outdated: where to recreate it on this page. */
  outdatedHint?: string;
}) {
  return (
    <Dialog open={!!target} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-3xl">
        {/* Keyed: every opening starts from the stored lines. */}
        {target && (
          <ServicesEditor
            key={target.billingDetailId}
            target={target}
            onClose={() => onOpenChange(false)}
            onSaved={onSaved}
            outdatedHint={outdatedHint}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function ServicesEditor({
  target,
  onClose,
  onSaved,
  outdatedHint,
}: {
  target: ServicesDialogTarget;
  onClose: () => void;
  onSaved: () => void;
  outdatedHint?: string;
}) {
  const id = target.billingDetailId;
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: servicesQueryKey(id),
    queryFn: () => getBillingDetailServicesAPI(id),
    // Always the stored lines, never a copy from before another save.
    staleTime: 0,
    gcTime: 0,
  });
  const stored = query.data;

  // Local edits on top of the stored lines; null until staff change something.
  const [lines, setLines] = useState<ServiceItem[] | null>(null);
  const [covered, setCovered] = useState<number | null | undefined>(undefined);
  const [saveError, setSaveError] = useState<string | null>(null);
  // What staff typed into Menge, per line, so "1," can stay on screen while they type "1,5".
  const [quantityText, setQuantityText] = useState<Record<number, string>>({});

  const currentLines = lines ?? stored?.services ?? [];
  const currentCovered = covered === undefined ? (stored?.sum_covered ?? 0) : covered;
  const locked = !!stored?.locked;
  const readOnly = locked || target.eventType === "ServicePacket";
  const coveredEditable = !readOnly && target.eventType !== "Entleistung";

  const preview = previewAmounts({
    lines: currentLines,
    covered: currentCovered ?? 0,
    eventType: target.eventType,
    packet: stored?.service_packet_amount ?? target.servicePacketAmount ?? 0,
  });
  const dirty = lines !== null || (covered !== undefined && covered !== (stored?.sum_covered ?? 0));
  const coveredError = coveredEditable ? coveredProblem(currentCovered, preview.serviceTotal) : null;
  const quantityError = currentLines.some((line) => !isValidQuantity(line.quantity_value));
  const canSave = !!stored && !readOnly && dirty && !coveredError && !quantityError;

  const save = useMutation({
    mutationFn: () => updateBillingDetailServicesAPI(id, currentLines, currentCovered ?? 0),
    onSuccess: (result) => {
      toast.success(
        result.pdf_state === "outdated"
          ? `Änderungen gespeichert. Das PDF zeigt noch die alten Beträge.${outdatedHint ? ` ${outdatedHint}` : ""}`
          : "Änderungen gespeichert."
      );
      // An open lines panel of the same invoice reloads, so it cannot save its older copy over this one.
      refreshSavedLines(queryClient, id);
      onSaved();
      onClose();
    },
    onError: (error) => {
      // A locked invoice (409) comes with a German sentence; anything else gets the generic text.
      setSaveError(
        error instanceof ApiError && error.status === 409
          ? error.message
          : "Die Änderungen konnten nicht gespeichert werden. Bitte versuchen Sie es erneut."
      );
    },
  });

  const updateQuantity = (index: number, raw: string) => {
    const quantity = parseQuantity(raw);
    setQuantityText((prev) => ({ ...prev, [index]: raw }));
    setLines(
      currentLines.map((line, i) =>
        i === index
          ? { ...line, quantity_value: quantity, line_total: isValidQuantity(quantity) ? lineTotal(quantity, line.unit_price) : 0 }
          : line
      )
    );
    setSaveError(null);
  };

  const removeLine = (index: number) => {
    setLines(currentLines.filter((_, i) => i !== index));
    // Indexes shift: show the remaining quantities from their numbers again.
    setQuantityText({});
    setSaveError(null);
  };

  const period = target.periodStart || target.periodEnd ? formatPeriod(target.periodStart, target.periodEnd) : null;

  return (
    <div className="flex flex-col gap-4">
      <DialogHeader>
        <DialogTitle>{target.heading ?? "Leistungen bearbeiten"} · {target.patientName}</DialogTitle>
        {/* Labels only, no explaining (QA M2/m16). */}
        <DialogDescription className={period ? undefined : "sr-only"}>
          {period ? `Leistungszeitraum ${period}` : "Leistungen bearbeiten"}
        </DialogDescription>
      </DialogHeader>

      {query.isError ? (
        <Alert variant="destructive">
          <CircleAlert aria-hidden="true" />
          <AlertDescription className="flex flex-col items-start gap-3">
            <span>Die Leistungen konnten nicht geladen werden. Bitte versuchen Sie es erneut.</span>
            <Button variant="outline" className="text-text-primary" onClick={() => query.refetch()}>
              Erneut versuchen
            </Button>
          </AlertDescription>
        </Alert>
      ) : query.isPending ? (
        <div className="flex flex-col gap-2" role="status" aria-label="Leistungen werden geladen">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-10 w-full" />
          ))}
        </div>
      ) : (
        <>
          {readOnly && (
            <Alert>
              <Lock strokeWidth={1.75} aria-hidden="true" />
              <AlertDescription>
                {locked
                  ? "Versendete Rechnungen können in der App nicht mehr geändert werden."
                  : "Diese Rechnung enthält nur das Leistungspaket. Es gibt keine Leistungen zu ändern."}
              </AlertDescription>
            </Alert>
          )}

          <Table flush rows="tall" containerClassName="[--flush-x:--spacing(5)]">
            <TableHeader>
              <TableRow>
                <TableHead>Leistung</TableHead>
                <TableHead className="w-28 text-right">Menge</TableHead>
                <TableHead className="text-right">Einzelpreis</TableHead>
                <TableHead className="text-right">Summe</TableHead>
                {!readOnly && <TableHead className="w-12"><span className="sr-only">Entfernen</span></TableHead>}
              </TableRow>
            </TableHeader>
            <TableBody>
              {currentLines.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={readOnly ? 4 : 5} className="py-6 text-center text-text-secondary">
                    Keine Leistungen vorhanden.
                  </TableCell>
                </TableRow>
              ) : (
                currentLines.map((line, index) => {
                  const invalid = !isValidQuantity(line.quantity_value);
                  const inputId = `menge-${id}-${index}`;
                  return (
                    <TableRow key={`${line.service_code}-${index}`}>
                      <TableCell className="whitespace-normal">
                        <span className="block text-text-primary">{line.service_description || "Ohne Beschreibung"}</span>
                        {line.service_code && (
                          <span className="block text-caption text-text-secondary tabular-nums">{line.service_code}</span>
                        )}
                      </TableCell>
                      <TableCell className="text-right">
                        <Label htmlFor={inputId} className="sr-only">
                          Menge: {line.service_description}
                        </Label>
                        <Input
                          id={inputId}
                          // Text, not type="number": some browsers drop "1,5" there (fe9 #12).
                          type="text"
                          inputMode="decimal"
                          autoComplete="off"
                          disabled={readOnly}
                          aria-invalid={invalid || undefined}
                          value={quantityText[index] ?? formatQuantity(line.quantity_value)}
                          onChange={(event) => updateQuantity(index, event.target.value)}
                          className="ml-auto h-8 w-24 text-right tabular-nums"
                        />
                      </TableCell>
                      <TableCell className="text-right tabular-nums">{formatEuro(line.unit_price)}</TableCell>
                      <TableCell className="text-right tabular-nums">{formatEuro(line.line_total)}</TableCell>
                      {!readOnly && (
                        <TableCell className="text-right">
                          <Button
                            size="icon-sm"
                            variant="ghost"
                            onClick={() => removeLine(index)}
                            aria-label={`Leistung entfernen: ${line.service_description}`}
                            title="Leistung entfernen"
                          >
                            <Trash2 strokeWidth={1.75} aria-hidden="true" />
                          </Button>
                        </TableCell>
                      )}
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
          {quantityError && (
            <p className="text-label text-danger-foreground">Bitte geben Sie bei jeder Leistung eine Menge wie 1 oder 1,5 ein (0 ist erlaubt).</p>
          )}

          <dl className="mt-1 grid gap-y-2 text-table sm:grid-cols-[1fr_auto] [&>dd]:sm:pl-6">
            <dt className="text-text-secondary">Leistungssumme</dt>
            <dd className="text-right tabular-nums text-text-primary">{formatEuro(preview.serviceTotal)}</dd>

            <dt className="self-center">
              <Label htmlFor={`kasse-${id}`} className="font-normal text-text-secondary">
                Von der Kasse bezahlt
              </Label>
            </dt>
            <dd className="flex flex-col items-end gap-1">
              <MoneyInput
                id={`kasse-${id}`}
                disabled={!coveredEditable}
                aria-invalid={!!coveredError || undefined}
                aria-describedby={coveredError ? `kasse-fehler-${id}` : undefined}
                value={currentCovered}
                onValueChange={(value) => {
                  setCovered(value);
                  setSaveError(null);
                }}
                className="h-8 w-36 text-right tabular-nums"
              />
              {coveredError && (
                <span id={`kasse-fehler-${id}`} className="text-label text-danger-foreground">
                  {coveredError}
                </span>
              )}
            </dd>

            {target.eventType === "SGBXI" && (
              <>
                <dt className="text-text-secondary">Investitionskosten (6&nbsp;%)</dt>
                <dd className="text-right tabular-nums text-text-primary">{formatEuro(preview.investment)}</dd>
              </>
            )}
            {(stored?.service_packet_amount ?? 0) > 0 && (
              <>
                <dt className="text-text-secondary">Leistungspaket</dt>
                <dd className="text-right tabular-nums text-text-primary">{formatEuro(stored?.service_packet_amount ?? 0)}</dd>
              </>
            )}
            <dt className="border-t border-border-subtle pt-2 font-semibold text-text-primary">
              Rechnungsbetrag{dirty && <span className="font-normal text-text-secondary"> (nach dem Speichern)</span>}
            </dt>
            <dd className="border-t border-border-subtle pt-2 text-right font-semibold tabular-nums text-text-primary">
              {/* Unchanged: the stored amount, the same as in the table and on the PDF. */}
              {formatEuro(dirty ? preview.invoiceAmount : (stored?.patient_pays ?? preview.invoiceAmount))}
            </dd>
          </dl>
        </>
      )}

      {saveError && (
        <Alert variant="destructive" role="alert">
          <CircleAlert aria-hidden="true" />
          <AlertDescription>{saveError}</AlertDescription>
        </Alert>
      )}

      <DialogFooter>
        {!readOnly && !dirty && !save.isPending && (
          // G13: a disabled button says why.
          <p id={`speichern-hinweis-${id}`} className="text-label text-text-secondary sm:mr-auto">
            Noch keine Änderungen.
          </p>
        )}
        <Button variant="outline" onClick={onClose} disabled={save.isPending}>
          {readOnly ? "Schließen" : "Abbrechen"}
        </Button>
        {!readOnly && (
          <Button
            onClick={() => save.mutate()}
            disabled={!canSave || save.isPending}
            aria-describedby={!dirty ? `speichern-hinweis-${id}` : undefined}
          >
            {save.isPending && <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden="true" />}
            Speichern
          </Button>
        )}
      </DialogFooter>
    </div>
  );
}
