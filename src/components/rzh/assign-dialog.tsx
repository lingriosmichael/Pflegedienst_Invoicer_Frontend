"use client";

import { useState } from "react";
import Link from "next/link";
import { useMutation, useQuery } from "@tanstack/react-query";
import { CircleAlert, ExternalLink, Loader2 } from "lucide-react";

import {
  getPatientPendingBillingAPI,
  listPatientsAPI,
  manuallyMatchReconciliationItemAPI,
  type ReconciliationItem,
} from "@/lib/api";
import { formatBillingMonth, formatEuro, formatPeriod } from "@/lib/format";
import { absetzungEuro, entlastungChoices, itemPatientName, patientForInsurance, rzhErrorText } from "@/lib/rzh-review";
import { toast } from "@/lib/toast";
import { cn } from "@/lib/utils";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { StatusBadge } from "@/components/ui/status-badge";
import { PatientCombobox } from "@/components/patient-combobox";

const sameInsurance = (a: string | null | undefined, b: string | null | undefined) =>
  (a ?? "").replace(/\s+/g, "").toUpperCase() === (b ?? "").replace(/\s+/g, "").toUpperCase();

/**
 * "Zuordnen" in the RZH-Abgleich (audit R4): pick the patient (preselected by
 * the Versicherungsnummer RZH printed), then one of their
 * Entlastungsleistungen (Pflegekonto 4064). Never a typed Care-Event-ID.
 * Assigning changes no amounts.
 */
export function AssignDialog({
  item,
  onOpenChange,
  onAssigned,
}: {
  item: ReconciliationItem | null;
  onOpenChange: (open: boolean) => void;
  onAssigned: () => void;
}) {
  return (
    <Dialog open={!!item} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-xl">
        {item && (
          <AssignForm key={item.reconciliation_item_id} item={item} onClose={() => onOpenChange(false)} onAssigned={onAssigned} />
        )}
      </DialogContent>
    </Dialog>
  );
}

function AssignForm({
  item,
  onClose,
  onAssigned,
}: {
  item: ReconciliationItem;
  onClose: () => void;
  onAssigned: () => void;
}) {
  const patientsQuery = useQuery({
    queryKey: ["patients"],
    queryFn: () => listPatientsAPI().then((d) => d.patients || []),
  });
  const patients = patientsQuery.data ?? [];
  const byInsurance = patientForInsurance(patients, item.insurance_number);

  const [pickedPatientId, setPickedPatientId] = useState<string | null>(null);
  const patientId = pickedPatientId ?? (byInsurance ? String(byInsurance.id) : item.patient_id ? String(item.patient_id) : null);
  const patient = patients.find((p) => String(p.id) === patientId) ?? null;
  const insuranceMismatch =
    !!patient && !!item.insurance_number && !!patient.insurance_number && !sameInsurance(patient.insurance_number, item.insurance_number);

  const servicesQuery = useQuery({
    queryKey: ["patient-billing", patientId],
    queryFn: () => getPatientPendingBillingAPI(patientId as string).then((d) => d.billing_details || []),
    enabled: !!patientId,
  });
  const choices = entlastungChoices(servicesQuery.data ?? [], item.candidate_care_event_ids);

  const [pickedEvent, setPickedEvent] = useState<{ patientId: string | null; careEventId: string } | null>(null);
  const defaultEvent =
    choices.find((c) => c.careEventId === item.matched_care_event_id)?.careEventId ??
    choices.find((c) => c.suggested)?.careEventId ??
    (choices.length === 1 ? choices[0].careEventId : null);
  const careEventId = pickedEvent?.patientId === patientId ? pickedEvent.careEventId : defaultEvent;

  const [error, setError] = useState<string | null>(null);
  const name = itemPatientName(item);
  const period = formatPeriod(item.service_period_start, item.service_period_end, "");

  const assign = useMutation({
    mutationFn: () => manuallyMatchReconciliationItemAPI(item.reconciliation_item_id, careEventId as string),
    onSuccess: () => {
      toast.success(`Absetzung für ${patient?.name ?? name} zugeordnet. Es wurden keine Beträge geändert.`);
      onAssigned();
      onClose();
    },
    onError: (e) => setError(rzhErrorText(e)),
  });

  const canSave = !!careEventId && !insuranceMismatch && !assign.isPending;

  return (
    <div className="flex flex-col gap-4">
      <DialogHeader>
        <DialogTitle>Absetzung zuordnen · {name}</DialogTitle>
        <DialogDescription>
          RZH hat {absetzungEuro(item.amount_cents)}
          {period ? ` für den Leistungszeitraum ${period}` : ""} abgesetzt. Wählen Sie die Entlastungsleistung, zu der
          diese Absetzung gehört. Es werden keine Beträge geändert.
        </DialogDescription>
      </DialogHeader>

      <div className="flex flex-col gap-2">
        <span id="zuordnen-patient" className="text-label font-medium text-text-primary">
          Patient
        </span>
        {patientsQuery.isPending ? (
          <Skeleton className="h-9 w-full" />
        ) : patientsQuery.isError ? (
          <p className="text-label text-danger-foreground">Die Patienten konnten nicht geladen werden. Bitte versuchen Sie es erneut.</p>
        ) : (
          <div aria-labelledby="zuordnen-patient">
            <PatientCombobox
              patients={patients.map((p) => ({ id: String(p.id), name: p.name }))}
              onSelect={(picked) => {
                setPickedPatientId(picked.id);
                setError(null);
              }}
              placeholder={patient ? patient.name : "Patient suchen …"}
            />
          </div>
        )}
        {!patientsQuery.isPending && !patientsQuery.isError && (
          <p className="text-label text-text-secondary">
            {byInsurance && patientId === String(byInsurance.id)
              ? "Vorgeschlagen anhand der Versicherungsnummer aus der RZH-Abrechnung."
              : !byInsurance
                ? "Kein Patient hat die Versicherungsnummer aus der RZH-Abrechnung. Wählen Sie den Patienten aus oder legen Sie ihn unter „Patienten“ an."
                : null}
          </p>
        )}
        {!byInsurance && !patientsQuery.isPending && (
          // A new tab: the dialog and the RZH page stay as they are (fe9 #12).
          <Link
            href="/patients"
            target="_blank"
            rel="noopener"
            className="inline-flex w-fit items-center gap-1 text-label font-medium text-primary underline-offset-4 hover:underline"
          >
            Patienten in neuem Tab öffnen
            <ExternalLink className="size-3.5" strokeWidth={1.75} aria-hidden="true" />
          </Link>
        )}
        {insuranceMismatch && (
          <Alert variant="warning">
            <CircleAlert aria-hidden="true" />
            <AlertDescription>
              Die Versicherungsnummer von {patient?.name} passt nicht zur RZH-Abrechnung. Diese Zuordnung ist nicht möglich.
            </AlertDescription>
          </Alert>
        )}
      </div>

      {patientId && !insuranceMismatch && (
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-2 text-label font-medium text-text-primary">Entlastungsleistung</legend>
          {servicesQuery.isPending ? (
            <div className="flex flex-col gap-2" role="status" aria-label="Leistungen werden geladen">
              <Skeleton className="h-14 w-full" />
              <Skeleton className="h-14 w-full" />
            </div>
          ) : servicesQuery.isError ? (
            <div className="flex flex-col items-start gap-2">
              <p className="text-label text-danger-foreground">Die Leistungen konnten nicht geladen werden.</p>
              <Button variant="outline" size="sm" onClick={() => servicesQuery.refetch()}>
                Erneut versuchen
              </Button>
            </div>
          ) : choices.length === 0 ? (
            <p className="text-body text-text-secondary">
              Für diesen Patienten ist keine passende Entlastungsleistung (Pflegekonto 4064) zu finden. Wenden Sie sich
              bitte an die Systembetreuung.
            </p>
          ) : (
            choices.map((choice) => {
              const checked = careEventId === choice.careEventId;
              return (
                <label
                  key={choice.careEventId}
                  className={cn(
                    "flex cursor-pointer items-start gap-3 rounded-lg border px-3 py-2.5 transition-colors duration-150 motion-reduce:transition-none has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-primary has-[:focus-visible]:ring-offset-2",
                    checked ? "border-primary bg-primary-soft" : "border-border-default hover:bg-surface-hover"
                  )}
                >
                  <input
                    type="radio"
                    name={`leistung-${item.reconciliation_item_id}`}
                    value={choice.careEventId}
                    checked={checked}
                    onChange={() => {
                      setPickedEvent({ patientId, careEventId: choice.careEventId });
                      setError(null);
                    }}
                    className="mt-1 size-4 accent-[var(--color-primary)]"
                  />
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="flex flex-wrap items-center gap-2 text-table font-medium text-text-primary tabular-nums">
                      {formatPeriod(choice.period.start, choice.period.end)}
                      {choice.suggested && <StatusBadge tone="accent">Vorschlag</StatusBadge>}
                    </span>
                    <span className="text-label text-text-secondary tabular-nums">
                      Abrechnungsmonat {formatBillingMonth(choice.invoicingMonth, "long")} · {formatEuro(choice.sumTotal ?? 0)}
                    </span>
                  </span>
                </label>
              );
            })
          )}
        </fieldset>
      )}

      {error && (
        <Alert variant="destructive" role="alert">
          <CircleAlert aria-hidden="true" />
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      <div className="flex flex-col-reverse gap-2 border-t border-border-subtle pt-4 sm:flex-row sm:justify-end">
        <Button variant="outline" onClick={onClose} disabled={assign.isPending}>
          Abbrechen
        </Button>
        <Button onClick={() => assign.mutate()} disabled={!canSave}>
          {assign.isPending && <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden="true" />}
          Zuordnen
        </Button>
      </div>
    </div>
  );
}
