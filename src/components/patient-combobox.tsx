"use client";

import { useState } from "react";
import { ChevronsUpDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

export interface ComboboxPatient {
  id: string;
  name: string;
}

interface PatientComboboxProps {
  patients: ComboboxPatient[];
  onSelect: (patient: ComboboxPatient) => void;
  excludeIds?: string[];
  disabled?: boolean;
  placeholder?: string;
}

export function PatientCombobox({
  patients,
  onSelect,
  excludeIds = [],
  disabled,
  placeholder = "Patientennamen durchsuchen...",
}: PatientComboboxProps) {
  const [open, setOpen] = useState(false);
  const available = patients.filter((p) => !excludeIds.includes(p.id));

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <Button
            variant="outline"
            role="combobox"
            aria-expanded={open}
            disabled={disabled}
            className="w-full justify-between font-normal text-muted-foreground"
          />
        }
      >
        {placeholder}
        <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
      </PopoverTrigger>
      <PopoverContent className="w-80 max-w-[90vw] p-0" align="start">
        <Command>
          <CommandInput placeholder="Suchen..." />
          <CommandList>
            <CommandEmpty>Keine Patienten gefunden</CommandEmpty>
            <CommandGroup>
              {available.map((patient) => (
                <CommandItem
                  key={patient.id}
                  value={patient.name}
                  onSelect={() => {
                    onSelect(patient);
                    setOpen(false);
                  }}
                >
                  {patient.name}
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
