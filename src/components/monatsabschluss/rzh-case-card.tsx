"use client";

import { useMemo, useRef, useState, type KeyboardEvent, type Ref } from "react";
import { useQuery } from "@tanstack/react-query";
import { CircleAlert, Loader2 } from "lucide-react";

import {
  confirmReconciliationPrivateAmountAPI,
  createPatientAPI,
  dismissReconciliationItemAPI,
  getPatientPendingBillingAPI,
  listPatientsAPI,
  manuallyMatchReconciliationItemAPI,
  retryReconciliationMatchingAPI,
  setServicePacketStartAPI,
  updatePatientAPI,
  type Patient,
  type PatientWrite,
  type ReconciliationCaseEntry,
} from "@/lib/api";
import { messageOf } from "@/lib/error-text";
import { formatBillingMonth, formatEuro, formatPeriod } from "@/lib/format";
import { plural } from "@/lib/month-issue";
import { savePatient } from "@/lib/save-patient";
import type { PacketAction } from "@/lib/service-packet";
import {
  answersOnEnter,
  caseCard,
  doneText,
  euroCents,
  monthLabel,
  patientPickPath,
  type CardAction,
  type PatientChoice,
  type StepCase,
} from "@/lib/rzh-cases";
import { entlastungChoices, rzhErrorText } from "@/lib/rzh-review";
import { toast } from "@/lib/toast";
import { cn } from "@/lib/utils";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { PatientCombobox } from "@/components/patient-combobox";
import { PatientFormDialog, type PatientPrefill } from "@/components/patients/patient-form-dialog";

type Panel = "dismiss" | "choose_patient" | "choose_entry" | null;
type PatientForm = { mode: "create" | "edit"; patientId?: string; prefill: PatientPrefill } | null;

/**
 * One RZH case (spec rzh-automatic §3.2): the question as the title, the
 * facts, the suggested answer as the main button, alternatives as links.
 * Answers use the existing endpoints: match (first, when the suggestion needs
 * it), confirm-private-amount, dismiss, retry-matching, patient create/update.
 * Nothing is confirmed without the click (Michael, 17 Dec 2026).
 */
export function RzhCaseCard({
  item,
  position,
  total,
  titleRef,
  onDecided,
  onSkip,
}: {
  item: StepCase;
  /** 1-based */
  position: number;
  total: number;
  titleRef: Ref<HTMLHeadingElement>;
  /** After an answer: reload the cases. `stay`: the same case stays current (it was only matched). */
  onDecided: (options?: { stay?: boolean }) => Promise<void>;
  onSkip: () => void;
}) {
  const card = useMemo(() => caseCard(item), [item]);
  const id = item.reconciliation_item_id;
  const [panel, setPanel] = useState<Panel>(card.primary.kind === "dismiss" ? "dismiss" : null);
  const [panelAction, setPanelAction] = useState<CardAction | null>(card.primary.kind === "dismiss" ? card.primary : null);
  const [reason, setReason] = useState(card.primary.kind === "dismiss" ? (card.primary.reasonText ?? "") : "");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [patientForm, setPatientForm] = useState<PatientForm>(null);
  const [patientFormError, setPatientFormError] = useState<string | null>(null);
  const primaryRef = useRef<HTMLButtonElement>(null);

  const patientsQuery = useQuery({
    queryKey: ["patients"],
    queryFn: () => listPatientsAPI().then((d) => d.patients || []),
    enabled: patientForm?.mode === "edit" || panel === "choose_patient",
  });

  const run = async (key: string, work: () => Promise<{ stay?: boolean } | void>) => {
    setBusy(key);
    setError(null);
    try {
      const options = await work();
      await onDecided(options ?? undefined);
    } catch (e) {
      setError(rzhErrorText(e));
    } finally {
      // The same case can stay current (only matched): its buttons must work again.
      setBusy(null);
    }
  };

  const confirm = (action: CardAction) =>
    run("confirm", async () => {
      if (action.requiresMatch && action.careEventId) await manuallyMatchReconciliationItemAPI(id, action.careEventId);
      await confirmReconciliationPrivateAmountAPI(id);
      toast.success(doneText(card, "confirm"));
    });

  const dismiss = () =>
    run("dismiss", async () => {
      await dismissReconciliationItemAPI(id, reason.trim());
      toast.success(doneText(card, "dismiss"));
    });

  const retry = () =>
    run("wait", async () => {
      const result = await retryReconciliationMatchingAPI();
      toast.success(
        result.newly_matched > 0
          ? `Erneut geprüft: ${plural(result.newly_matched, "Absetzung", "Absetzungen")} neu zugeordnet.`
          : "Erneut geprüft. Die Leistung ist noch nicht da."
      );
      return { stay: result.newly_matched > 0 };
    });

  const match = (careEventId: string) =>
    run("match", async () => {
      await manuallyMatchReconciliationItemAPI(id, careEventId);
      toast.success(doneText(card, "match"));
      return { stay: true };
    });

  const openPanel = (action: CardAction, kind: Exclude<Panel, null>) => {
    setError(null);
    setPanelAction(action);
    if (kind === "dismiss") setReason(action.reasonText ?? "");
    setPanel(kind);
  };

  const start = (action: CardAction) => {
    if (!action.enabled) return;
    switch (action.kind) {
      case "confirm":
        return confirm(action);
      case "dismiss":
        return panel === "dismiss" ? dismiss() : openPanel(action, "dismiss");
      case "wait":
        return retry();
      case "choose_patient":
        return openPanel(action, "choose_patient");
      case "choose_entry":
        return openPanel(action, "choose_entry");
      case "set_insurance_number":
        setPatientFormError(null);
        return setPatientForm({ mode: "edit", patientId: action.patientId, prefill: { insurance_number: action.insuranceNumber ?? "" } });
      case "create_patient":
        setPatientFormError(null);
        return setPatientForm({
          mode: "create",
          prefill: { name: action.patientName ?? "", insurance_number: action.insuranceNumber ?? "" },
        });
    }
  };

  const savePatientForm = (values: PatientWrite, packet: PacketAction) => {
    const form = patientForm;
    if (!form) return;
    setBusy("patient");
    setPatientFormError(null);
    const save =
      form.mode === "create"
        ? createPatientAPI(values)
        : savePatient(form.patientId as string, values, packet, { updatePatient: updatePatientAPI, setPacketStart: setServicePacketStartAPI });
    save
      .then(async () => {
        setPatientForm(null);
        toast.success(form.mode === "create" ? `Patient ${values.name} angelegt.` : `Versicherungsnummer bei ${values.name} gespeichert.`);
        // The Absetzung finds the patient by the number now (changes no amounts).
        await retryReconciliationMatchingAPI().catch(() => null);
        await onDecided({ stay: true });
        setBusy(null);
      })
      .catch((e) => {
        setPatientFormError(messageOf(e, form.mode === "create" ? "Der Patient konnte nicht angelegt werden." : "Die Änderungen konnten nicht gespeichert werden."));
        setBusy(null);
      });
  };

  const editPatient: Patient | null =
    patientForm?.mode === "edit" ? (patientsQuery.data ?? []).find((p) => String(p.id) === patientForm.patientId) ?? null : null;
  const patientFormOpen = !!patientForm && (patientForm.mode === "create" || !!editPatient);
  const prefill = patientForm?.prefill ?? null;

  // Enter on the focused title answers with the suggestion (spec §3 keyboard).
  const onTitleKey = (event: KeyboardEvent<HTMLHeadingElement>) => {
    if (answersOnEnter(event) && card.primary.enabled && !busy) {
      event.preventDefault();
      primaryRef.current?.click();
    }
  };

  const isBusy = busy !== null;
  const titleId = `rzh-fall-${id}`;
  const disabledId = `rzh-fall-${id}-gesperrt`;

  return (
    <article aria-labelledby={titleId} className="flex flex-col gap-4 rounded-lg border border-border-default bg-surface p-5 shadow-xs">
      <div className="flex flex-col gap-1">
        <p className="text-caption font-medium text-text-secondary tabular-nums">
          Absetzung {position} von {total}
        </p>
        <h3
          id={titleId}
          ref={titleRef}
          tabIndex={-1}
          onKeyDown={onTitleKey}
          className="text-title font-semibold text-text-primary outline-none focus-visible:rounded-sm focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
        >
          {card.title}
        </h3>
        <p className="text-label text-text-secondary tabular-nums">{card.meta.join(" · ")}</p>
      </div>

      {card.facts.length > 0 && (
        <dl className="grid grid-cols-1 gap-x-6 gap-y-2 sm:grid-cols-3">
          {card.facts.map((fact) => (
            <div key={fact.label} className="flex flex-col gap-0.5">
              <dt className="text-label text-text-secondary">{fact.label}</dt>
              <dd className="text-body font-medium text-text-primary tabular-nums">{fact.value}</dd>
            </div>
          ))}
        </dl>
      )}
      {card.smallFact && <p className="-mt-2 text-label text-text-secondary tabular-nums">{card.smallFact}</p>}

      {card.note && (
        <p className={cn("max-w-prose text-body", card.note.tone === "warning" ? "text-warning-foreground" : "text-text-primary")}>
          {card.note.text}
        </p>
      )}

      {panel === "dismiss" && (
        <div className="flex max-w-xl flex-col gap-2">
          <Label htmlFor={`${id}-grund`}>Grund</Label>
          <Input
            id={`${id}-grund`}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            onKeyDown={(event) => {
              if (answersOnEnter(event) && reason.trim() && !isBusy) {
                event.preventDefault();
                dismiss();
              }
            }}
            aria-describedby={`${id}-grund-hinweis`}
          />
          <p id={`${id}-grund-hinweis`} className="text-label text-text-secondary">
            Der Patient erhält dafür keine Rechnung. Der Grund bleibt in der Historie sichtbar.
          </p>
        </div>
      )}

      {panel === "choose_patient" && panelAction && (
        <PatientPick
          item={item}
          choices={panelAction.patients ?? []}
          patients={patientsQuery.data}
          patientsLoading={patientsQuery.isPending}
          patientsError={patientsQuery.isError}
          onRetryPatients={() => patientsQuery.refetch()}
          busy={isBusy}
          onMatch={match}
          onSetInsurance={(choice) => {
            setPatientFormError(null);
            setPatientForm({ mode: "edit", patientId: choice.patientId, prefill: { insurance_number: choice.insuranceNumber ?? item.facts.insurance_number ?? "" } });
          }}
          onCancel={() => setPanel(null)}
        />
      )}

      {panel === "choose_entry" && panelAction && (
        <EntryPick
          item={item}
          patientId={item.patient_id}
          entries={panelAction.entries ?? []}
          busy={isBusy}
          onMatch={match}
          onCancel={() => setPanel(null)}
        />
      )}

      {error && (
        <Alert variant="destructive" role="alert">
          <CircleAlert aria-hidden="true" />
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      {panel !== "choose_patient" && panel !== "choose_entry" && (
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            {panel === "dismiss" && card.primary.kind !== "dismiss" ? (
              <>
                <Button onClick={dismiss} disabled={!reason.trim() || isBusy}>
                  {busy === "dismiss" && <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden="true" />}
                  Ohne Rechnung abschließen
                  <span className="sr-only">: {card.name}, {card.amount}</span>
                </Button>
                <Button variant="link" className="px-0" onClick={() => setPanel(null)} disabled={isBusy}>
                  Abbrechen
                </Button>
              </>
            ) : (
              <>
                <Button
                  ref={primaryRef}
                  className="h-auto min-h-10 whitespace-normal text-left"
                  onClick={() => start(card.primary)}
                  disabled={!card.primary.enabled || isBusy || (card.primary.kind === "dismiss" && !reason.trim())}
                  aria-describedby={!card.primary.enabled ? disabledId : undefined}
                >
                  {busy !== null && busy !== "patient" && <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden="true" />}
                  {card.primary.label}
                </Button>
                {card.secondary.map((action) => (
                  <Button
                    key={action.kind}
                    variant="link"
                    className="h-auto min-h-10 px-0 whitespace-normal"
                    onClick={() => start(action)}
                    disabled={!action.enabled || isBusy}
                  >
                    {action.label}
                  </Button>
                ))}
              </>
            )}
            {total > 1 && (
              <Button variant="ghost" className="ml-auto text-text-secondary" onClick={onSkip} disabled={isBusy}>
                Überspringen
              </Button>
            )}
          </div>
          {!card.primary.enabled && (
            <p id={disabledId} className="text-label text-text-secondary">
              {card.primary.disabledReason}
            </p>
          )}
        </div>
      )}

      <PatientFormDialog
        open={patientFormOpen}
        onOpenChange={(open) => {
          if (!open && busy !== "patient") setPatientForm(null);
        }}
        patient={patientForm?.mode === "edit" ? editPatient : null}
        prefill={prefill}
        onSubmit={savePatientForm}
        isSubmitting={busy === "patient"}
        submitError={patientFormError}
      />
      {patientForm?.mode === "edit" && !editPatient && (
        <p className="text-label text-text-secondary" role="status">
          {patientsQuery.isError ? "Die Patienten konnten nicht geladen werden. Bitte versuchen Sie es erneut." : "Patient wird geladen …"}
        </p>
      )}
    </article>
  );
}

/** choose_patient: the backend's candidates, or every patient; then the patient's Leistung. */
function PatientPick({
  item,
  choices,
  patients,
  patientsLoading,
  patientsError,
  onRetryPatients,
  busy,
  onMatch,
  onSetInsurance,
  onCancel,
}: {
  item: StepCase;
  choices: PatientChoice[];
  patients: Patient[] | undefined;
  patientsLoading: boolean;
  patientsError: boolean;
  onRetryPatients: () => void;
  busy: boolean;
  onMatch: (careEventId: string) => void;
  onSetInsurance: (choice: PatientChoice) => void;
  onCancel: () => void;
}) {
  const [pickedId, setPickedId] = useState<string | null>(choices.length === 1 ? choices[0].patientId : null);
  const fromList = choices.find((c) => c.patientId === pickedId) ?? null;
  const fromAll = (patients ?? []).find((p) => String(p.id) === pickedId) ?? null;
  const pickedName = fromList?.name ?? fromAll?.name ?? null;

  // The backend matches only to the patient with the RZH Versicherungsnummer. A matched
  // case (name_differs) is re-matched, never given a second patient with that number.
  const matched = item.match_status === "matched";
  const path =
    fromList || fromAll
      ? patientPickPath({
          matched,
          rzhNumber: item.facts.insurance_number,
          fromChoices: fromList ? { setsNumber: !!fromList.insuranceNumber } : null,
          pickedNumber: fromAll?.insurance_number,
        })
      : null;
  const needsNumber = path === "set_number";
  const wrongNumber = path === "wrong_number";

  return (
    <fieldset className="flex flex-col gap-3">
      <legend className="mb-2 text-label font-medium text-text-primary">Patient</legend>
      {choices.length > 0 ? (
        <div className="flex flex-col gap-2">
          {choices.map((choice) => (
            <ChoiceRow
              key={choice.patientId}
              name={`patient-${item.reconciliation_item_id}`}
              checked={pickedId === choice.patientId}
              onChange={() => setPickedId(choice.patientId)}
              title={choice.name}
              detail={
                choice.insuranceNumber
                  ? choice.currentInsuranceNumber
                    ? "Hat eine andere Versicherungsnummer"
                    : "Ohne Versicherungsnummer"
                  : null
              }
            />
          ))}
        </div>
      ) : patientsLoading ? (
        <Skeleton className="h-10 w-full max-w-md" />
      ) : patientsError ? (
        <div className="flex flex-col items-start gap-2">
          <p className="text-label text-danger-foreground">Die Patienten konnten nicht geladen werden.</p>
          <Button variant="outline" size="sm" onClick={onRetryPatients}>
            Erneut versuchen
          </Button>
        </div>
      ) : (
        <div className="max-w-md">
          <PatientCombobox
            patients={(patients ?? []).map((p) => ({ id: String(p.id), name: p.name }))}
            onSelect={(picked) => setPickedId(picked.id)}
            placeholder={pickedName ?? "Patient suchen …"}
          />
        </div>
      )}

      {wrongNumber && (
        <p className="text-body text-warning-foreground">
          {matched
            ? `${pickedName} hat nicht die Versicherungsnummer aus der RZH-Datei. Zuordnen ist nur zu einem Patienten mit dieser Nummer möglich.`
            : `${pickedName} hat eine andere Versicherungsnummer als die RZH-Datei. Diese Zuordnung ist nicht möglich.`}
        </p>
      )}

      {pickedId && needsNumber && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <Button
            onClick={() =>
              onSetInsurance(fromList ?? { patientId: pickedId, name: pickedName ?? "", insuranceNumber: item.facts.insurance_number ?? "" })
            }
            disabled={busy}
          >
            Versicherungsnummer bei {pickedName} eintragen und zuordnen
          </Button>
          <Button variant="link" className="px-0" onClick={onCancel} disabled={busy}>
            Abbrechen
          </Button>
        </div>
      )}

      {pickedId && !needsNumber && !wrongNumber && (
        <EntryPick item={item} patientId={pickedId} entries={[]} busy={busy} onMatch={onMatch} onCancel={onCancel} />
      )}

      {!pickedId && (
        <div>
          <Button variant="link" className="px-0" onClick={onCancel}>
            Abbrechen
          </Button>
        </div>
      )}
    </fieldset>
  );
}

interface EntryOption {
  careEventId: string;
  period: string;
  detail: string;
}

/** choose_entry: the backend's entries, or the patient's Entlastungsleistungen (4064). Never an ID field. */
function EntryPick({
  item,
  patientId,
  entries,
  busy,
  onMatch,
  onCancel,
}: {
  item: StepCase;
  patientId: string | null;
  entries: ReconciliationCaseEntry[];
  busy: boolean;
  onMatch: (careEventId: string) => void;
  onCancel: () => void;
}) {
  const own = entries.length > 0;
  const servicesQuery = useQuery({
    queryKey: ["patient-billing", patientId],
    queryFn: () => getPatientPendingBillingAPI(patientId as string).then((d) => d.billing_details || []),
    enabled: !own && !!patientId,
  });

  const options: EntryOption[] = own
    ? entries.map((entry) => ({
        careEventId: entry.care_event_id,
        period: formatPeriod(entry.period_start_date, entry.period_end_date),
        detail: [
          monthLabel(entry.leistungsmonat) ? `Leistungsmonat ${monthLabel(entry.leistungsmonat)}` : null,
          entry.billed_cents != null ? `Abgerechnet ${euroCents(entry.billed_cents)}` : null,
        ]
          .filter(Boolean)
          .join(" · "),
      }))
    : entlastungChoices(servicesQuery.data ?? [], null).map((choice) => ({
        careEventId: choice.careEventId,
        period: formatPeriod(choice.period.start, choice.period.end),
        detail: `Abrechnungsmonat ${formatBillingMonth(choice.invoicingMonth, "long")} · Abgerechnet ${formatEuro(choice.sumTotal ?? 0)}`,
      }));

  const [picked, setPicked] = useState<string | null>(null);
  const careEventId = picked ?? (options.length === 1 ? options[0].careEventId : null);

  return (
    <fieldset className="flex flex-col gap-3">
      <legend className="mb-2 text-label font-medium text-text-primary">Entlastungsleistung</legend>
      {!own && !patientId ? (
        <p className="text-body text-text-secondary">Bitte wählen Sie zuerst den Patienten.</p>
      ) : !own && servicesQuery.isPending ? (
        <div className="flex flex-col gap-2" role="status" aria-label="Leistungen werden geladen">
          <Skeleton className="h-14 w-full max-w-xl" />
          <Skeleton className="h-14 w-full max-w-xl" />
        </div>
      ) : !own && servicesQuery.isError ? (
        <div className="flex flex-col items-start gap-2">
          <p className="text-label text-danger-foreground">Die Leistungen konnten nicht geladen werden.</p>
          <Button variant="outline" size="sm" onClick={() => servicesQuery.refetch()}>
            Erneut versuchen
          </Button>
        </div>
      ) : options.length === 0 ? (
        <p className="max-w-prose text-body text-text-secondary">
          Für diesen Patienten ist keine Entlastungsleistung (Pflegekonto 4064) importiert.
        </p>
      ) : (
        <div className="flex max-w-xl flex-col gap-2">
          {options.map((option) => (
            <ChoiceRow
              key={option.careEventId}
              name={`leistung-${item.reconciliation_item_id}`}
              checked={careEventId === option.careEventId}
              onChange={() => setPicked(option.careEventId)}
              title={option.period}
              detail={option.detail}
            />
          ))}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <Button onClick={() => careEventId && onMatch(careEventId)} disabled={!careEventId || busy}>
          {busy && <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden="true" />}
          Zuordnen
        </Button>
        <Button variant="link" className="px-0" onClick={onCancel} disabled={busy}>
          Abbrechen
        </Button>
      </div>
    </fieldset>
  );
}

function ChoiceRow({
  name,
  checked,
  onChange,
  title,
  detail,
}: {
  name: string;
  checked: boolean;
  onChange: () => void;
  title: string;
  detail: string | null;
}) {
  return (
    <label
      className={cn(
        "flex min-h-11 cursor-pointer items-start gap-3 rounded-lg border px-3 py-2.5 transition-colors duration-150 motion-reduce:transition-none has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-primary has-[:focus-visible]:ring-offset-2",
        checked ? "border-primary bg-primary-soft" : "border-border-default hover:bg-surface-hover"
      )}
    >
      <input type="radio" name={name} checked={checked} onChange={onChange} className="mt-1 size-4 accent-[var(--color-primary)]" />
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="text-table font-medium text-text-primary tabular-nums">{title}</span>
        {detail && <span className="text-label text-text-secondary tabular-nums">{detail}</span>}
      </span>
    </label>
  );
}

/** Loading: the card at its final size. */
export function RzhCaseCardSkeleton() {
  return (
    <div className="flex flex-col gap-4 rounded-lg border border-border-default bg-surface p-5" aria-hidden="true">
      <div className="flex flex-col gap-1.5">
        <Skeleton className="h-3 w-28" />
        <Skeleton className="h-5 w-96 max-w-full" />
        <Skeleton className="h-3.5 w-72 max-w-full" />
      </div>
      <div className="grid grid-cols-1 gap-x-6 gap-y-2 sm:grid-cols-3">
        {[0, 1, 2].map((key) => (
          <div key={key} className="flex flex-col gap-1">
            <Skeleton className="h-3.5 w-24" />
            <Skeleton className="h-5 w-20" />
          </div>
        ))}
      </div>
      <div className="flex gap-4">
        <Skeleton className="h-10 w-64 max-w-full" />
        <Skeleton className="h-10 w-40" />
      </div>
    </div>
  );
}
