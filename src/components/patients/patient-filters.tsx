"use client";

import { Search } from "lucide-react";

import { InputGroup, InputGroupInput, InputGroupAddon } from "@/components/ui/input-group";

interface PatientFiltersProps {
  search: string;
  onSearchChange: (value: string) => void;
}

export function PatientFilters({ search, onSearchChange }: PatientFiltersProps) {
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <InputGroup className="sm:max-w-sm">
        <InputGroupAddon>
          <Search className="size-4 text-text-muted" />
        </InputGroupAddon>
        <InputGroupInput
          placeholder="Name, Versicherungsnummer oder Adresse"
          value={search}
          onChange={(e) => onSearchChange(e.target.value)}
          aria-label="Patienten durchsuchen"
        />
      </InputGroup>
    </div>
  );
}
