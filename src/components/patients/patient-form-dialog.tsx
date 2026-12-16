"use client";

import { useEffect } from "react";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Loader2 } from "lucide-react";

import type { Patient } from "@/lib/api";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";

const patientSchema = z.object({
  name: z.string().min(1, "Name ist erforderlich"),
  birthdate: z.string(),
  insurance_number: z.string().min(1, "Versicherungsnummer ist erforderlich"),
  care_level: z.string(),
  street_name: z.string(),
  street_number: z.string(),
  postal_code: z.string(),
  city: z.string(),
  debtor_number: z.string(),
  include_service_packet: z.boolean(),
});

export type PatientFormValues = z.infer<typeof patientSchema>;

const EMPTY_VALUES: PatientFormValues = {
  name: "",
  birthdate: "",
  insurance_number: "",
  care_level: "",
  street_name: "",
  street_number: "",
  postal_code: "",
  city: "",
  debtor_number: "",
  include_service_packet: false,
};

const FIELD_LABELS: { key: keyof PatientFormValues; label: string; type?: string }[] = [
  { key: "name", label: "Name" },
  { key: "birthdate", label: "Geburtsdatum", type: "date" },
  { key: "insurance_number", label: "Versicherungsnummer" },
  { key: "care_level", label: "Pflegestufe" },
  { key: "street_name", label: "Straße" },
  { key: "street_number", label: "Hausnummer" },
  { key: "postal_code", label: "Postleitzahl" },
  { key: "city", label: "Stadt" },
  { key: "debtor_number", label: "Schuldnernummer" },
];

interface PatientFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  patient?: Patient | null;
  onSubmit: (values: PatientFormValues) => void;
  isSubmitting?: boolean;
}

export function PatientFormDialog({ open, onOpenChange, patient, onSubmit, isSubmitting }: PatientFormDialogProps) {
  const isEdit = !!patient;
  const {
    register,
    handleSubmit,
    reset,
    control,
    formState: { errors },
  } = useForm<PatientFormValues>({
    resolver: zodResolver(patientSchema),
    defaultValues: EMPTY_VALUES,
  });

  useEffect(() => {
    if (open) {
      reset(
        patient
          ? {
              name: patient.name ?? "",
              birthdate: patient.birthdate ?? "",
              insurance_number: patient.insurance_number ?? "",
              care_level: patient.care_level ?? "",
              street_name: patient.street_name ?? "",
              street_number: patient.street_number ?? "",
              postal_code: patient.postal_code ?? "",
              city: patient.city ?? "",
              debtor_number: patient.debtor_number ?? "",
              include_service_packet: patient.include_service_packet ?? false,
            }
          : EMPTY_VALUES
      );
    }
  }, [open, patient, reset]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg" showCloseButton>
        <DialogHeader>
          <DialogTitle>{isEdit ? "Patient bearbeiten" : "Neuer Patient"}</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-4">
          <div className="grid max-h-[55vh] grid-cols-1 gap-3 overflow-y-auto pr-1 sm:grid-cols-2">
            {FIELD_LABELS.map(({ key, label, type }) => (
              <div key={key} className="flex flex-col gap-1.5">
                <Label htmlFor={`patient-${key}`}>{label}</Label>
                <Input
                  id={`patient-${key}`}
                  type={type ?? "text"}
                  aria-invalid={!!errors[key]}
                  {...register(key)}
                />
                {errors[key] && <p className="text-label text-danger-foreground">{errors[key]?.message}</p>}
              </div>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <Controller
              control={control}
              name="include_service_packet"
              render={({ field }) => (
                <Checkbox
                  id="patient-include-service-packet"
                  checked={field.value}
                  onCheckedChange={(checked) => field.onChange(!!checked)}
                />
              )}
            />
            <Label htmlFor="patient-include-service-packet">Leistungspaket (40,00 €) berechnen</Label>
          </div>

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
