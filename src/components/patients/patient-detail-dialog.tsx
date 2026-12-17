"use client";

import Link from "next/link";
import { ReceiptText } from "lucide-react";

import type { Patient } from "@/lib/api";
import { invoicesHref } from "@/lib/invoice-list";
import { Button, buttonVariants } from "@/components/ui/button";
import { formatBirthdate } from "@/lib/service-packet";
import { formatAddress, PacketCell } from "./patients-table";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

interface PatientDetailDialogProps {
  patient: Patient | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** "Bearbeiten" in the footer opens the patient form. */
  onEdit: (patient: Patient) => void;
}

function Field({ label, children, wide = false }: { label: string; children: React.ReactNode; wide?: boolean }) {
  return (
    <div className={wide ? "col-span-2 flex flex-col gap-0.5" : "flex flex-col gap-0.5"}>
      <dt className="text-label text-text-secondary">{label}</dt>
      <dd className="text-text-primary">{children}</dd>
    </div>
  );
}

/** Patient ansehen (review X4): one address field, read in one column; footer band as in every dialog. */
export function PatientDetailDialog({ patient, open, onOpenChange, onEdit }: PatientDetailDialogProps) {
  const address = patient ? formatAddress(patient) : "";
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{patient?.name ?? "Patient"}</DialogTitle>
        </DialogHeader>
        {patient && (
          <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-table">
            <Field label="Geburtsdatum">
              <span className="tabular-nums">{formatBirthdate(patient.birthdate)}</span>
            </Field>
            <Field label="Pflegegrad">{patient.care_level || "–"}</Field>
            <Field label="Versicherungsnummer">
              <span className="tabular-nums">{patient.insurance_number || "–"}</span>
            </Field>
            <Field label="Schuldnernummer">
              <span className="tabular-nums">{patient.debtor_number || "–"}</span>
            </Field>
            <Field label="Adresse" wide>
              {address || "–"}
            </Field>
            <Field label="Leistungspaket" wide>
              <PacketCell patient={patient} />
            </Field>
          </dl>
        )}
        {patient && (
          <DialogFooter>
            <Link href={invoicesHref({ patientId: patient.id })} className={buttonVariants({ variant: "outline" })}>
              <ReceiptText strokeWidth={1.75} aria-hidden="true" />
              Rechnungen ansehen
            </Link>
            <Button onClick={() => onEdit(patient)}>Bearbeiten</Button>
          </DialogFooter>
        )}
      </DialogContent>
    </Dialog>
  );
}
