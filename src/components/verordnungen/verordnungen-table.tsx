"use client";

import { useMutation } from "@tanstack/react-query";
import { Image as ImageIcon, Loader2 } from "lucide-react";

import { openVerordnungFotoAPI } from "@/lib/api";
import { messageOf } from "@/lib/error-text";
import { toast } from "@/lib/toast";
import { NARROW_QUERY, useMediaQuery } from "@/lib/use-media-query";
import { VERORDNUNG_STATUS, restText, zeitraumText, type VerordnungRow } from "@/lib/verordnungen";
import { cn } from "@/lib/utils";
import { StatusBadge } from "@/components/ui/status-badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

/** Badge plus "noch 3 Tage" for Läuft bald ab (BR-3); the only states are the three badges. */
function StatusCell({ row }: { row: VerordnungRow }) {
  const rest = restText(row);
  return (
    <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
      <StatusBadge status={VERORDNUNG_STATUS[row.status]} icon />
      {rest && <span className="text-label whitespace-nowrap text-text-secondary tabular-nums">{rest}</span>}
    </span>
  );
}

/**
 * "Foto": the photo through the authenticated endpoint, in a new tab opened on
 * the click (spec AC 16, §9.10). Without a stored photo: a dash.
 */
function PhotoButton({ row, className }: { row: VerordnungRow; className?: string }) {
  const open = useMutation({
    mutationFn: ({ id, target }: { id: string; target: Window | null }) => openVerordnungFotoAPI(id, target),
    onError: (error) => toast.error(messageOf(error, "Das Foto konnte nicht geladen werden.")),
  });
  if (!row.photoId) return <span className={cn("text-text-muted", className)}>–</span>;
  const id = row.photoId;
  return (
    <button
      type="button"
      onClick={() => {
        // Opened on the click itself, so the browser does not block it as a pop-up.
        const target = window.open("", "_blank");
        open.mutate({ id, target });
      }}
      disabled={open.isPending}
      aria-label={`Foto der Verordnung von ${row.patientName} öffnen`}
      className={cn(
        "inline-flex min-h-8 items-center gap-1.5 rounded-sm text-table font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-surface disabled:opacity-60",
        className
      )}
    >
      {open.isPending ? (
        <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
      ) : (
        <ImageIcon className="size-4" strokeWidth={1.75} aria-hidden="true" />
      )}
      Foto
    </button>
  );
}

/** Patient · Leistungen · Zeitraum · Status · Foto; below `sm` one stacked item per row (review G8). */
export function VerordnungenTable({ rows }: { rows: VerordnungRow[] }) {
  const narrow = useMediaQuery(NARROW_QUERY);

  if (narrow) {
    return (
      <ul aria-label="Verordnungen" className="-mx-5 divide-y divide-border-subtle">
        {rows.map((row) => (
          <li key={row.key} className="flex flex-col gap-1.5 px-5 py-3">
            <div className="flex items-start gap-3">
              <p className="min-w-0 flex-1 truncate text-table font-medium text-text-primary">{row.patientName}</p>
              <StatusBadge status={VERORDNUNG_STATUS[row.status]} icon />
            </div>
            <p className="text-label text-text-secondary">{row.leistungen.join(", ")}</p>
            <div className="flex items-center gap-3">
              <p className="min-w-0 flex-1 text-label text-text-secondary tabular-nums">
                {zeitraumText(row.validFrom, row.validTo)}
                {restText(row) && ` · ${restText(row)}`}
              </p>
              {row.photoId && <PhotoButton row={row} />}
            </div>
          </li>
        ))}
      </ul>
    );
  }

  return (
    <Table flush containerClassName="border-y-0">
      <TableHeader>
        <TableRow>
          <TableHead className="whitespace-nowrap">Patient</TableHead>
          <TableHead className="whitespace-nowrap">Leistungen</TableHead>
          <TableHead className="whitespace-nowrap">Zeitraum</TableHead>
          <TableHead className="whitespace-nowrap">Status</TableHead>
          <TableHead className="text-right whitespace-nowrap">Foto</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((row) => (
          <TableRow key={row.key}>
            <TableCell className="align-middle font-medium text-text-primary">{row.patientName}</TableCell>
            <TableCell className="align-middle text-text-secondary">{row.leistungen.join(", ")}</TableCell>
            <TableCell className="align-middle whitespace-nowrap tabular-nums">{zeitraumText(row.validFrom, row.validTo)}</TableCell>
            <TableCell className="align-middle">
              <StatusCell row={row} />
            </TableCell>
            <TableCell className="text-right align-middle">
              <PhotoButton row={row} />
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
