"use client";

import type { Patient } from "@/lib/api";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";

const FIELD_LABELS: { key: keyof Patient; label: string }[] = [
  { key: "birthdate", label: "Geburtsdatum" },
  { key: "insurance_number", label: "Versicherungsnummer" },
  { key: "care_level", label: "Pflegestufe" },
  { key: "street_name", label: "Straße" },
  { key: "street_number", label: "Hausnummer" },
  { key: "postal_code", label: "Postleitzahl" },
  { key: "city", label: "Stadt" },
  { key: "debtor_number", label: "Schuldnernummer" },
];

interface PatientDetailDialogProps {
  patient: Patient | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function PatientDetailDialog({ patient, open, onOpenChange }: PatientDetailDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{patient?.name ?? "Patient"}</DialogTitle>
        </DialogHeader>
        {patient && (
          <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
            {FIELD_LABELS.map(({ key, label }) => (
              <div key={key} className="flex flex-col gap-0.5">
                <dt className="text-xs text-text-muted">{label}</dt>
                <dd className="text-foreground">{(patient[key] as string) || "-"}</dd>
              </div>
            ))}
            <div className="flex flex-col gap-0.5">
              <dt className="text-xs text-text-muted">Servicepaket</dt>
              <dd className="text-foreground">{patient.include_service_packet ? "Ja" : "Nein"}</dd>
            </div>
          </dl>
        )}
      </DialogContent>
    </Dialog>
  );
}
