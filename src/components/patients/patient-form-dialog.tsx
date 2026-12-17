"use client";

import { useEffect, useMemo, useRef } from "react";
import { Controller, useForm, useWatch, type Control } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Loader2, TriangleAlert } from "lucide-react";

import type { Patient, PatientWrite } from "@/lib/api";
import { billingMonthLabel, shiftBillingMonth } from "@/lib/billing-month";
import {
  birthdateToInput,
  birthdateToSave,
  defaultLastChargedMonth,
  defaultStartMonth,
  lastChargedMonthOptions,
  packetAction,
  reasonRequired,
  startOptionsFor,
  wasOn,
  unreadableBirthdate,
  type PacketAction,
} from "@/lib/service-packet";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

const REASON_MAX_LENGTH = 500;

const patientSchema = z.object({
  name: z.string().min(1, "Bitte geben Sie den Namen ein."),
  birthdate: z.string(),
  insurance_number: z.string().min(1, "Bitte geben Sie die Versicherungsnummer ein."),
  care_level: z.string(),
  street_name: z.string(),
  street_number: z.string(),
  postal_code: z.string(),
  city: z.string(),
  debtor_number: z.string(),
  include_service_packet: z.boolean(),
  /** Start month (box ticked) or last charged month (box unticked), `MMYYYY`. */
  packet_month: z.string(),
  packet_reason: z.string().max(REASON_MAX_LENGTH, `Höchstens ${REASON_MAX_LENGTH} Zeichen.`),
});

type FormValues = z.infer<typeof patientSchema>;

type TextField = Exclude<keyof FormValues, "include_service_packet" | "packet_month" | "packet_reason">;

/** Pflegegrad 1–5 (P1); the import stores the digit. "" = not known. */
const CARE_LEVELS = ["1", "2", "3", "4", "5"];
const NO_CARE_LEVEL = "none";

/** Select items: 1–5, "nicht angegeben", and a stored value outside 1–5 as it is (never lost on save). */
function careLevelItems(stored: string): Record<string, string> {
  const items: Record<string, string> = { [NO_CARE_LEVEL]: "Nicht angegeben" };
  for (const level of CARE_LEVELS) items[level] = `Pflegegrad ${level}`;
  const value = stored.trim();
  if (value && !CARE_LEVELS.includes(value)) items[value] = value;
  return items;
}

const FIELD_LABELS: { key: TextField; label: string; type?: string }[] = [
  { key: "name", label: "Name" },
  { key: "birthdate", label: "Geburtsdatum", type: "date" },
  { key: "insurance_number", label: "Versicherungsnummer" },
  { key: "care_level", label: "Pflegegrad" },
  { key: "street_name", label: "Straße" },
  { key: "street_number", label: "Hausnummer" },
  { key: "postal_code", label: "Postleitzahl" },
  { key: "city", label: "Stadt" },
  { key: "debtor_number", label: "Schuldnernummer" },
];

/** Fields filled in from elsewhere (RZH case: name and Versicherungsnummer from the RZH file). */
export type PatientPrefill = Partial<Pick<PatientWrite, "name" | "insurance_number">>;

function initialValues(patient: Patient | null | undefined, startDefault?: string | null, prefill?: PatientPrefill | null): FormValues {
  const on = wasOn(patient);
  return {
    name: prefill?.name ?? patient?.name ?? "",
    birthdate: birthdateToInput(patient?.birthdate),
    insurance_number: prefill?.insurance_number ?? patient?.insurance_number ?? "",
    care_level: patient?.care_level ?? "",
    street_name: patient?.street_name ?? "",
    street_number: patient?.street_number ?? "",
    postal_code: patient?.postal_code ?? "",
    city: patient?.city ?? "",
    debtor_number: patient?.debtor_number ?? "",
    // A profile whose toggle is off but whose history is still on shows the
    // box unticked with the "bis" month: saving writes the stop.
    include_service_packet: patient?.include_service_packet ?? false,
    packet_month:
      on && !patient?.service_packet_start_needed && patient?.service_packet_since
        ? patient.service_packet_since
        : patient?.include_service_packet || !on
          ? (startDefault ?? defaultStartMonth())
          : defaultLastChargedMonth(),
    packet_reason: "",
  };
}

interface PatientFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  patient?: Patient | null;
  onSubmit: (values: PatientWrite, packet: PacketAction) => void;
  isSubmitting?: boolean;
  /** Error from the last save, shown in the dialog. */
  submitError?: string | null;
  /** Opened from "Patient öffnen": focus the Leistungspaket month. */
  focusPacket?: boolean;
  /** Opened from "Patient öffnen": the month being billed, proposed as the start month. */
  startMonthDefault?: string | null;
  /** Values that replace the stored ones when the dialog opens; staff see and can change them. */
  prefill?: PatientPrefill | null;
}

export function PatientFormDialog({
  open,
  onOpenChange,
  patient,
  onSubmit,
  isSubmitting,
  submitError,
  focusPacket,
  startMonthDefault,
  prefill,
}: PatientFormDialogProps) {
  const isEdit = !!patient;
  const packetMonthRef = useRef<HTMLButtonElement>(null);
  const {
    register,
    handleSubmit,
    reset,
    control,
    setError,
    setValue,
    formState: { errors },
  } = useForm<FormValues>({
    resolver: zodResolver(patientSchema),
    defaultValues: initialValues(null),
  });

  useEffect(() => {
    if (open) reset(initialValues(patient, startMonthDefault, prefill));
  }, [open, patient, startMonthDefault, prefill, reset]);

  const enabled = useWatch({ control, name: "include_service_packet" });
  const month = useWatch({ control, name: "packet_month" });
  const reason = useWatch({ control, name: "packet_reason" });
  const before = wasOn(patient);
  const since = patient?.service_packet_since ?? null;
  const undecided = !!patient?.service_packet_start_needed;

  // Ticking or unticking the box moves the month to the default of the new state.
  const onToggle = (checked: boolean) => {
    const initial = initialValues(patient, startMonthDefault);
    if (checked === initial.include_service_packet) {
      setValue("packet_month", initial.packet_month);
    } else {
      setValue("packet_month", checked ? (startMonthDefault ?? defaultStartMonth()) : defaultLastChargedMonth());
    }
    setValue("packet_reason", "");
  };

  const showMonth = enabled || before;
  const options = useMemo(
    () => (enabled ? startOptionsFor(patient) : lastChargedMonthOptions(since)),
    [enabled, patient, since]
  );
  // A stored month outside the list (older than three years) stays selectable.
  const monthOptions = month && !options.includes(month) ? [...options, month] : options;
  // Off, and the last charged month is the one before the start: nothing is charged at all (pr6 #4).
  const noneMonth = !enabled && since ? shiftBillingMonth(since, -1) : null;
  const items = Object.fromEntries(
    monthOptions.map((m) => [m, m === noneMonth ? "gar nicht berechnen" : billingMonthLabel(m)])
  );
  const unreadable = unreadableBirthdate(patient);
  const birthdateMissing = !!patient?.needs_review && birthdateToInput(patient?.birthdate) === "";
  const input = { enabled, month, reason };
  const needsReason = showMonth && reasonRequired(patient, input);

  const submit = (values: FormValues) => {
    const action = packetAction(patient, { enabled: values.include_service_packet, month: values.packet_month, reason: values.packet_reason });
    if (reasonRequired(patient, { enabled: values.include_service_packet, month: values.packet_month, reason: values.packet_reason }) && !values.packet_reason.trim()) {
      setError("packet_reason", { message: "Bitte geben Sie einen Grund an." }, { shouldFocus: true });
      return;
    }
    const body: PatientWrite = {
      name: values.name,
      // Unchanged dates go back as stored, a changed one in the import's format; see birthdateToSave.
      birthdate: birthdateToSave(values.birthdate, patient),
      insurance_number: values.insurance_number,
      care_level: values.care_level,
      street_name: values.street_name,
      street_number: values.street_number,
      postal_code: values.postal_code,
      city: values.city,
      debtor_number: values.debtor_number,
      include_service_packet: values.include_service_packet,
    };
    if (action.kind === "switch_on" || action.kind === "switch_off") {
      body.service_packet_month = action.month;
      if (action.reason) body.service_packet_reason = action.reason;
    }
    onSubmit(body, action);
  };

  const monthLabel = enabled ? "ab" : month === noneMonth ? null : "bis einschließlich";
  let hint: string | null = null;
  if (enabled && undecided) {
    hint = "Für diesen Patienten ist noch kein Startmonat festgelegt. Ohne Startmonat können die Rechnungen nicht ausgestellt werden.";
  } else if (enabled && before && since) {
    hint = `Berechnet ab ${billingMonthLabel(since)}. Der Startmonat lässt sich nur vorverlegen.`;
  } else if (enabled && !before) {
    hint = "Vorgeschlagen ist der Monat, der gerade abgerechnet wird.";
  } else if (!enabled && before && month && month === noneMonth) {
    hint = "Das Leistungspaket wird für diesen Patienten gar nicht berechnet.";
  } else if (!enabled && before && month) {
    hint = `Ab ${billingMonthLabel(shiftBillingMonth(month, 1))} wird kein Leistungspaket mehr berechnet.`;
  }
  const reasonLabel = !enabled
    ? "Grund für das frühere Ende"
    : undecided
      ? "Grund für den Startmonat"
      : "Grund für den früheren Startmonat";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg" showCloseButton initialFocus={focusPacket ? packetMonthRef : undefined}>
        <DialogHeader>
          <DialogTitle>{isEdit ? "Patient bearbeiten" : "Neuer Patient"}</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit(submit)} className="flex flex-col gap-4" noValidate>
          <div className="flex max-h-[60vh] flex-col gap-4 overflow-y-auto pr-1">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {FIELD_LABELS.map(({ key, label, type }) =>
                key === "care_level" ? (
                  <CareLevelField key={key} control={control} stored={patient?.care_level ?? ""} />
                ) : (
                  <div key={key} className="flex flex-col gap-1.5">
                    <Label htmlFor={`patient-${key}`}>{label}</Label>
                    <Input
                      id={`patient-${key}`}
                      type={type ?? "text"}
                      lang={type === "date" ? "de-DE" : undefined}
                      aria-invalid={!!errors[key]}
                      {...register(key)}
                    />
                    {errors[key] && <p className="text-label text-danger-foreground">{errors[key]?.message}</p>}
                    {key === "birthdate" && birthdateMissing && !errors[key] && (
                      // pr6 #6: the flag only clears once a real date is entered.
                      <p className="text-label text-warning-foreground">
                        {unreadable ? `Gespeichert ist „${unreadable}“, das ist kein gültiges Datum. ` : "Das Geburtsdatum fehlt. "}
                        Bis Sie es eintragen, bleibt „Angaben prüfen“.
                      </p>
                    )}
                  </div>
                )
              )}
            </div>

            <fieldset
              className="flex flex-col gap-3 rounded-lg border border-border-default p-3"
              aria-describedby={hint ? "patient-packet-hint" : undefined}
            >
              <legend className="sr-only">Leistungspaket</legend>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                <div className="flex items-center gap-2">
                  <Controller
                    control={control}
                    name="include_service_packet"
                    render={({ field }) => (
                      <Checkbox
                        id="patient-include-service-packet"
                        checked={field.value}
                        onCheckedChange={(checked) => {
                          field.onChange(!!checked);
                          onToggle(!!checked);
                        }}
                      />
                    )}
                  />
                  <Label htmlFor="patient-include-service-packet">Leistungspaket (40,00 €) berechnen</Label>
                </div>
                {showMonth && (
                  <div className="flex items-center gap-2">
                    {monthLabel && (
                      <span id="patient-packet-month-label" className="text-body text-text-secondary">
                        {monthLabel}
                      </span>
                    )}
                    <Controller
                      control={control}
                      name="packet_month"
                      render={({ field }) => (
                        <Select
                          items={items}
                          value={field.value}
                          onValueChange={(value) => {
                            if (!value) return;
                            field.onChange(value);
                          }}
                        >
                          <SelectTrigger
                            ref={packetMonthRef}
                            id="patient-packet-month"
                            aria-labelledby="patient-include-service-packet patient-packet-month-label patient-packet-month"
                            className="h-9 min-w-40 tabular-nums"
                          >
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent alignItemWithTrigger={false} align="start" className="max-h-72">
                            {monthOptions.map((m) => (
                              <SelectItem key={m} value={m} className="py-1.5 text-table">
                                {items[m]}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      )}
                    />
                  </div>
                )}
              </div>

              {showMonth && hint && (
                <p
                  id="patient-packet-hint"
                  className={
                    enabled && undecided
                      ? "flex items-start gap-1.5 text-label text-warning-foreground"
                      : "text-label text-text-secondary"
                  }
                >
                  {enabled && undecided && (
                    <TriangleAlert className="mt-0.5 size-3.5 shrink-0 text-amber" strokeWidth={1.75} aria-hidden="true" />
                  )}
                  {hint}
                </p>
              )}

              {needsReason && (
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="patient-packet-reason">{reasonLabel}</Label>
                  <Textarea
                    id="patient-packet-reason"
                    rows={2}
                    maxLength={REASON_MAX_LENGTH}
                    aria-invalid={!!errors.packet_reason}
                    aria-describedby="patient-packet-reason-hint"
                    {...register("packet_reason")}
                  />
                  <p id="patient-packet-reason-hint" className="text-label text-text-secondary">
                    Der Grund wird mit der Änderung gespeichert.
                  </p>
                  {errors.packet_reason && (
                    <p className="text-label text-danger-foreground">{errors.packet_reason.message}</p>
                  )}
                </div>
              )}
            </fieldset>
          </div>

          {submitError && (
            <Alert variant="destructive" role="alert">
              <TriangleAlert strokeWidth={1.75} aria-hidden="true" />
              <AlertDescription>{submitError}</AlertDescription>
            </Alert>
          )}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Abbrechen
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting && <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden="true" />}
              Speichern
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Pflegegrad as a select (P1): 1–5 or "Nicht angegeben"; a stored value outside 1–5 stays selectable. */
function CareLevelField({ control, stored }: { control: Control<FormValues>; stored: string }) {
  const careItems = careLevelItems(stored);
  return (
    <div className="flex flex-col gap-1.5">
      <Label id="patient-care_level-label">Pflegegrad</Label>
      <Controller
        control={control}
        name="care_level"
        render={({ field }) => (
          <Select
            items={careItems}
            value={field.value.trim() || NO_CARE_LEVEL}
            onValueChange={(value) => value && field.onChange(value === NO_CARE_LEVEL ? "" : value)}
          >
            <SelectTrigger id="patient-care_level" aria-labelledby="patient-care_level-label" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent alignItemWithTrigger={false} align="start">
              {Object.entries(careItems).map(([value, label]) => (
                <SelectItem key={value} value={value} className="py-1.5 text-table">
                  {label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      />
    </div>
  );
}
