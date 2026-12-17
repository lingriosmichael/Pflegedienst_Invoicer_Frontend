"use client";

import Link from "next/link";
import { ReceiptText } from "lucide-react";

import type { Patient } from "@/lib/api";
import { invoicesHref } from "@/lib/invoice-list";
import { buttonVariants } from "@/components/ui/button";
import { formatBirthdate } from "@/lib/service-packet";
import { PacketCell } from "./patients-table";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";

const FIELD_LABELS: { key: keyof Patient; label: string }[] = [
  { key: "insurance_number", label: "Versicherungsnummer" },
  { key: "care_level", label: "Pflegegrad" },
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
          <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-table">
            <div className="flex flex-col gap-0.5">
              <dt className="text-label text-text-secondary">Geburtsdatum</dt>
              <dd className="text-text-primary tabular-nums">{formatBirthdate(patient.birthdate)}</dd>
            </div>
            {FIELD_LABELS.map(({ key, label }) => (
              <div key={key} className="flex flex-col gap-0.5">
                <dt className="text-label text-text-secondary">{label}</dt>
                <dd className="text-text-primary">{(patient[key] as string) || "–"}</dd>
              </div>
            ))}
            <div className="flex flex-col gap-0.5">
              <dt className="text-label text-text-secondary">Leistungspaket</dt>
              <dd className="text-text-primary">
                <PacketCell patient={patient} />
              </dd>
            </div>
          </dl>
        )}
        {patient && (
          <Link href={invoicesHref({ patientId: patient.id })} className={buttonVariants({ variant: "outline", className: "w-fit" })}>
            <ReceiptText strokeWidth={1.75} aria-hidden="true" />
            Rechnungen ansehen
          </Link>
        )}
      </DialogContent>
    </Dialog>
  );
}
