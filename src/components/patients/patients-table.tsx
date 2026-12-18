"use client";

import { useMemo } from "react";
import {
  type ColumnDef,
  flexRender,
  getCoreRowModel,
  getPaginationRowModel,
  useReactTable,
} from "@tanstack/react-table";

import type { Patient } from "@/lib/api";
import { formatBillingMonth } from "@/lib/format";
import { NARROW_QUERY, useMediaQuery } from "@/lib/use-media-query";
import { formatBirthdate, packetDisplay } from "@/lib/service-packet";
import { StatusBadge } from "@/components/ui/status-badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { PatientActions } from "./patient-actions";
import { PatientsPagination } from "./patients-pagination";

interface PatientsTableProps {
  patients: Patient[];
  onEdit: (patient: Patient) => void;
  onView: (patient: Patient) => void;
  onDelete: (patient: Patient) => void;
}

export function PacketCell({ patient }: { patient: Patient }) {
  const packet = packetDisplay(patient);
  if (packet.kind === "start_missing") {
    return (
      <StatusBadge tone="warning" icon>
        Startmonat fehlt
      </StatusBadge>
    );
  }
  if (packet.kind === "stop_missing") {
    return (
      <StatusBadge tone="warning" icon>
        Endmonat fehlt
      </StatusBadge>
    );
  }
  if (packet.kind === "since") {
    return <span className="whitespace-nowrap tabular-nums">ab {formatBillingMonth(packet.month)}</span>;
  }
  return <span className="text-text-secondary">Nein</span>;
}

export function formatAddress(patient: Patient): string {
  const streetLine = [patient.street_name, patient.street_number].filter(Boolean).join(" ");
  const cityLine = [patient.postal_code, patient.city].filter(Boolean).join(" ");
  const combined = [streetLine, cityLine].filter(Boolean).join(", ");
  return combined || patient.address || "–";
}

export function PatientsTable({ patients, onEdit, onView, onDelete }: PatientsTableProps) {
  const columns = useMemo<ColumnDef<Patient>[]>(
    () => [
      {
        accessorKey: "name",
        header: "Name",
        cell: ({ row }) => (
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            {/* P1: the name opens "Patient ansehen". */}
            <button
              type="button"
              onClick={() => onView(row.original)}
              className="rounded-sm text-left font-medium text-text-primary underline-offset-4 hover:text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
            >
              {row.original.name}
            </button>
            {row.original.needs_review && <StatusBadge tone="warning">Angaben prüfen</StatusBadge>}
          </span>
        ),
      },
      {
        accessorKey: "birthdate",
        header: "Geburtsdatum",
        cell: ({ row }) => <span className="whitespace-nowrap tabular-nums">{formatBirthdate(row.original.birthdate)}</span>,
      },
      {
        accessorKey: "care_level",
        header: "Pflegegrad",
        cell: ({ row }) => <span className="whitespace-nowrap">{row.original.care_level || "–"}</span>,
      },
      {
        id: "service_packet",
        header: "Leistungspaket",
        cell: ({ row }) => <PacketCell patient={row.original} />,
      },
      {
        id: "address",
        header: "Adresse",
        cell: ({ row }) => {
          // P2: one line; the full address in the tooltip.
          const address = formatAddress(row.original);
          return (
            <span className="block max-w-64 truncate whitespace-nowrap text-text-secondary" title={address}>
              {address}
            </span>
          );
        },
      },
      {
        id: "actions",
        header: () => <span className="sr-only">Aktionen</span>,
        cell: ({ row }) => <PatientActions patient={row.original} onEdit={onEdit} onDelete={onDelete} />,
      },
    ],
    [onEdit, onView, onDelete]
  );

  const narrow = useMediaQuery(NARROW_QUERY);
  const table = useReactTable({
    data: patients,
    columns,
    getCoreRowModel: getCoreRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    initialState: { pagination: { pageSize: 10 } },
  });

  if (narrow) {
    // G8: below sm one stacked item per patient: name and "⋯", then the facts on one line.
    const pageRows = table.getRowModel().rows;
    return (
      <div className="flex flex-col">
        <ul aria-label="Patienten" className="-mx-5 divide-y divide-border-subtle">
          {pageRows.map(({ original: patient }) => (
            <li key={patient.id} className="flex flex-col gap-1 px-5 py-3">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onView(patient)}
                  className="min-w-0 flex-1 truncate rounded-sm text-left text-table font-medium text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                  {patient.name}
                </button>
                {patient.needs_review && <StatusBadge tone="warning">Angaben prüfen</StatusBadge>}
                <PatientActions patient={patient} onEdit={onEdit} onDelete={onDelete} />
              </div>
              <p className="truncate text-label text-text-secondary tabular-nums">
                {[`Pflegegrad ${patient.care_level || "–"}`, formatBirthdate(patient.birthdate), formatAddress(patient)].join(" · ")}
              </p>
            </li>
          ))}
        </ul>
        {table.getPageCount() > 1 && (
          <div className="-mx-5 border-t border-border-subtle py-3">
            <PatientsPagination table={table} />
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-col">
      {/* G3: flush to the card's edges; the card's own border closes it on every side. */}
      <Table flush containerClassName="border-y-0">
          <TableHeader>
            {table.getHeaderGroups().map((headerGroup) => (
              <TableRow key={headerGroup.id}>
                {headerGroup.headers.map((header) => (
                  <TableHead key={header.id} className="whitespace-nowrap">
                    {header.isPlaceholder ? null : flexRender(header.column.columnDef.header, header.getContext())}
                  </TableHead>
                ))}
              </TableRow>
            ))}
          </TableHeader>
          <TableBody>
            {table.getRowModel().rows.length === 0 ? (
              <TableRow>
                <TableCell colSpan={columns.length} className="py-8 text-center text-text-secondary">
                  Keine Patienten gefunden
                </TableCell>
              </TableRow>
            ) : (
              table.getRowModel().rows.map((row) => (
                <TableRow key={row.id}>
                  {row.getVisibleCells().map((cell) => (
                    <TableCell key={cell.id} className="align-middle">
                      {flexRender(cell.column.columnDef.cell, cell.getContext())}
                    </TableCell>
                  ))}
                </TableRow>
              ))
            )}
          </TableBody>
      </Table>
      {table.getPageCount() > 1 && (
        <div className="border-t border-border-subtle py-3">
          <PatientsPagination table={table} />
        </div>
      )}
    </div>
  );
}
