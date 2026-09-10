"use client";

import { Pencil, Eye, MoreVertical, Trash2 } from "lucide-react";

import type { Patient } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

interface PatientActionsProps {
  patient: Patient;
  onEdit: (patient: Patient) => void;
  onView: (patient: Patient) => void;
  onDelete: (patient: Patient) => void;
}

export function PatientActions({ patient, onEdit, onView, onDelete }: PatientActionsProps) {
  return (
    <div className="flex items-center justify-end gap-1.5">
      <IconButton label="Bearbeiten" onClick={() => onEdit(patient)}>
        <Pencil className="size-4" />
      </IconButton>
      <IconButton label="Ansehen" onClick={() => onView(patient)}>
        <Eye className="size-4" />
      </IconButton>
      <DropdownMenu>
        <DropdownMenuTrigger render={<Button variant="outline" size="icon" aria-label="Weitere Aktionen" />}>
          <MoreVertical className="size-4" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem variant="destructive" onClick={() => onDelete(patient)}>
            <Trash2 className="size-4" />
            Löschen
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
