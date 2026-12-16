"use client";

import type { Table } from "@tanstack/react-table";
import { ChevronLeft, ChevronRight } from "lucide-react";

import { cn } from "@/lib/utils";

export function PatientsPagination<T>({ table }: { table: Table<T> }) {
  const pageCount = table.getPageCount();
  if (pageCount <= 1) return null;

  const current = table.getState().pagination.pageIndex;
  const pages = Array.from({ length: pageCount }, (_, i) => i);

  return (
    <div className="flex items-center justify-center gap-1.5" role="navigation" aria-label="Seitennavigation">
      <button
        type="button"
        onClick={() => table.previousPage()}
        disabled={!table.getCanPreviousPage()}
        aria-label="Vorherige Seite"
        className="flex size-10 items-center justify-center rounded-md border border-border text-text-secondary hover:bg-surface-hover hover:text-text-primary disabled:pointer-events-none disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
      >
        <ChevronLeft className="size-4" strokeWidth={1.75} aria-hidden="true" />
      </button>
      {pages.map((p) => (
        <button
          key={p}
          type="button"
          onClick={() => table.setPageIndex(p)}
          aria-current={p === current ? "page" : undefined}
          aria-label={`Seite ${p + 1}`}
          className={cn(
            "flex size-10 items-center justify-center rounded-md text-table font-medium tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-surface",
            p === current
              ? "border border-primary bg-primary text-primary-foreground"
              : "border border-border text-text-secondary hover:bg-surface-hover hover:text-foreground"
          )}
        >
          {p + 1}
        </button>
      ))}
      <button
        type="button"
        onClick={() => table.nextPage()}
        disabled={!table.getCanNextPage()}
        aria-label="Nächste Seite"
        className="flex size-10 items-center justify-center rounded-md border border-border text-text-secondary hover:bg-surface-hover hover:text-text-primary disabled:pointer-events-none disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
      >
        <ChevronRight className="size-4" strokeWidth={1.75} aria-hidden="true" />
      </button>
    </div>
  );
}
