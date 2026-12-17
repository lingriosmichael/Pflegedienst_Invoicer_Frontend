"use client";

import Link from "next/link";
import { MoreHorizontal, Pencil, ReceiptText, Trash2 } from "lucide-react";

import type { Patient } from "@/lib/api";
import { invoicesHref } from "@/lib/invoice-list";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

interface PatientActionsProps {
  patient: Patient;
  onEdit: (patient: Patient) => void;
  onDelete: (patient: Patient) => void;
}

/**
 * One "⋯" per row (review P1, Michael's mockup): Bearbeiten · Rechnungen
 * ansehen · Löschen. "Ansehen" is the patient's name in the first column.
 */
export function PatientActions({ patient, onEdit, onDelete }: PatientActionsProps) {
  return (
    <div className="flex items-center justify-end">
      <DropdownMenu>
        <DropdownMenuTrigger
          render={<Button variant="ghost" size="icon-sm" aria-label={`Weitere Aktionen: ${patient.name}`} title="Weitere Aktionen" />}
        >
          <MoreHorizontal className="size-4" strokeWidth={1.75} aria-hidden="true" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-auto min-w-48">
          <DropdownMenuItem onClick={() => onEdit(patient)}>
            <Pencil className="size-4" strokeWidth={1.75} aria-hidden="true" />
            Bearbeiten
          </DropdownMenuItem>
          {/* P5: the patient's invoices across all months ("Rechnungen", patient filter). */}
          <DropdownMenuItem render={<Link href={invoicesHref({ patientId: patient.id })} />}>
            <ReceiptText className="size-4" strokeWidth={1.75} aria-hidden="true" />
            Rechnungen ansehen
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" onClick={() => onDelete(patient)}>
            <Trash2 className="size-4" strokeWidth={1.75} aria-hidden="true" />
            Löschen
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
