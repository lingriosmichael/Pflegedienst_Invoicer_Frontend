"use client";

import { X } from "lucide-react";

import { PatientCombobox, type ComboboxPatient } from "@/components/patient-combobox";

interface PatientSelectorProps<T extends ComboboxPatient> {
  patients: ComboboxPatient[];
  selected: T | null;
  onSelect: (patient: ComboboxPatient) => void;
  onClear: () => void;
  disabled?: boolean;
  placeholder?: string;
}

export function PatientSelector<T extends ComboboxPatient>({
  patients,
  selected,
  onSelect,
  onClear,
  disabled,
  placeholder = "Patient suchen...",
}: PatientSelectorProps<T>) {
  if (selected) {
    return (
      <div className="flex items-center gap-2">
        <span className="inline-flex items-center gap-2 rounded-full border border-amber/25 bg-amber-soft px-3 py-1.5 text-sm font-medium text-amber">
          {selected.name}
          <button
            type="button"
            onClick={onClear}
            aria-label={`${selected.name} abwählen`}
            className="flex size-4 items-center justify-center rounded-full hover:bg-amber/20"
          >
            <X className="size-3" />
          </button>
        </span>
      </div>
    );
  }

  return (
    <PatientCombobox patients={patients} onSelect={onSelect} disabled={disabled} placeholder={placeholder} />
  );
}
