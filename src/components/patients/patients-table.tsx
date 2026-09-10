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
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { PatientActions } from "./patient-actions";
import { PatientsPagination } from "./patients-pagination";

interface PatientsTableProps {
  patients: Patient[];
  onEdit: (patient: Patient) => void;
  onView: (patient: Patient) => void;
  onDelete: (patient: Patient) => void;
}

function formatAddress(patient: Patient): string {
  const streetLine = [patient.street_name, patient.street_number].filter(Boolean).join(" ");
  const cityLine = [patient.postal_code, patient.city].filter(Boolean).join(" ");
  const combined = [streetLine, cityLine].filter(Boolean).join(", ");
  return combined || patient.address || "-";
}

export function PatientsTable({ patients, onEdit, onView, onDelete }: PatientsTableProps) {
  const columns = useMemo<ColumnDef<Patient>[]>(
    () => [
      {
        accessorKey: "name",
        header: "Name",
        cell: ({ row }) => <span className="font-medium text-foreground">{row.original.name}</span>,
      },
      {
        accessorKey: "birthdate",
        header: "Geburtsdatum",
        cell: ({ row }) => <span className="whitespace-nowrap">{row.original.birthdate || "-"}</span>,
      },
      {
        id: "address",
        header: "Adresse",
        cell: ({ row }) => (
          <span className="block max-w-[240px] text-wrap text-text-secondary">{formatAddress(row.original)}</span>
        ),
      },
      {
        id: "actions",
        header: () => <span className="block text-right">Aktionen</span>,
        cell: ({ row }) => (
          <PatientActions patient={row.original} onEdit={onEdit} onView={onView} onDelete={onDelete} />
        ),
      },
    ],
    [onEdit, onView, onDelete]
  );

  const table = useReactTable({
    data: patients,
    columns,
    getCoreRowModel: getCoreRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    initialState: { pagination: { pageSize: 10 } },
  });

  return (
    <div className="flex flex-col gap-4">
      <div className="overflow-x-auto">
        <Table>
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
                    <TableCell key={cell.id} className="whitespace-normal align-middle">
                      {flexRender(cell.column.columnDef.cell, cell.getContext())}
                    </TableCell>
                  ))}
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>
      <PatientsPagination table={table} />
    </div>
  );
}
