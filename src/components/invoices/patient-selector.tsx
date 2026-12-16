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
  placeholder = "Patient suchen …",
}: PatientSelectorProps<T>) {
  if (selected) {
    return (
      <div className="flex items-center gap-2">
        <span className="inline-flex items-center gap-1 rounded-full border border-primary-border bg-primary-soft py-1 pr-1 pl-3 text-table font-medium text-primary">
          {selected.name}
          <button
            type="button"
            onClick={onClear}
            aria-label={`${selected.name} abwählen`}
            className="flex size-7 items-center justify-center rounded-full hover:bg-primary/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            <X className="size-4" strokeWidth={1.75} aria-hidden="true" />
          </button>
        </span>
      </div>
    );
  }

  return (
    <PatientCombobox patients={patients} onSelect={onSelect} disabled={disabled} placeholder={placeholder} />
  );
}
