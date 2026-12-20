"use client";

import { useMutation } from "@tanstack/react-query";
import { Image as ImageIcon, Loader2 } from "lucide-react";

import { FOTO_POPUP_BLOCKED, openFotoTab, openVerordnungFotoAPI, type VerordnungLine } from "@/lib/api";
import { messageOf } from "@/lib/error-text";
import { toast } from "@/lib/toast";
import { NARROW_QUERY, useMediaQuery } from "@/lib/use-media-query";
import { VERORDNUNG_STATUS, restText, zeitraumText } from "@/lib/verordnungen";
import { cn } from "@/lib/utils";
import { StatusBadge } from "@/components/ui/status-badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

const FOCUS_RING =
  "rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-surface";

/** Badge plus "noch 3 Tage" for Läuft bald ab (BR-3); the only states are the three badges. */
function StatusCell({ line }: { line: VerordnungLine }) {
  const rest = restText(line);
  return (
    <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
      <StatusBadge status={VERORDNUNG_STATUS[line.status]} icon />
      {rest && <span className="text-label whitespace-nowrap text-text-secondary tabular-nums">{rest}</span>}
    </span>
  );
}

/**
 * "Foto": the photo through the authenticated endpoint, in a new tab opened on
 * the click (spec AC 16, §9.10). Without a stored photo: a dash.
 */
export function PhotoButton({ line, iconOnly = false, className }: { line: VerordnungLine; iconOnly?: boolean; className?: string }) {
  const open = useMutation({
    mutationFn: ({ id, target }: { id: string; target: Window }) => openVerordnungFotoAPI(id, target),
    onError: (error) => toast.error(messageOf(error, "Das Foto konnte nicht geladen werden.")),
  });
  if (!line.has_photo) {
    return <span className={cn("text-text-muted", iconOnly && "inline-flex min-w-8 justify-center", className)}>–</span>;
  }
  return (
    <button
      type="button"
      onClick={() => {
        // Opened on the click itself, so the browser does not block it as a pop-up.
        const target = openFotoTab();
        if (!target) {
          toast.error(FOTO_POPUP_BLOCKED);
          return;
        }
        open.mutate({ id: line.verordnung_id, target });
      }}
      disabled={open.isPending}
      aria-label={`Foto der Verordnung ${line.leistung} von ${line.patient_name} öffnen`}
      title={iconOnly ? "Foto öffnen" : undefined}
      className={cn(
        "inline-flex min-h-8 items-center gap-1.5 text-table font-medium text-primary underline-offset-4 hover:underline disabled:opacity-60",
        iconOnly && "min-w-8 justify-center",
        FOCUS_RING,
        className
      )}
    >
      {open.isPending ? (
        <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
      ) : (
        <ImageIcon className="size-4" strokeWidth={1.75} aria-hidden="true" />
      )}
      {!iconOnly && "Foto"}
    </button>
  );
}

/** The patient name opens the Verlauf (as the name opens "Patient ansehen" on Patienten, P1). */
function PatientButton({ line, onOpen, className }: { line: VerordnungLine; onOpen: (line: VerordnungLine) => void; className?: string }) {
  return (
    <button
      type="button"
      onClick={() => onOpen(line)}
      aria-haspopup="dialog"
      className={cn(
        "text-left font-medium text-text-primary underline-offset-4 hover:text-primary hover:underline",
        FOCUS_RING,
        className
      )}
    >
      {line.patient_name}
    </button>
  );
}

function dash(value: string) {
  return value.trim() || "–";
}

/** "Kompression · 2× täglich" for the stacked rows and the Verlauf. */
export function leistungText(line: VerordnungLine): string {
  return line.haeufigkeit ? `${line.leistung} · ${line.haeufigkeit}` : line.leistung;
}

/**
 * Patient · Leistung · Häufigkeit · Gültig · Status · Arzt · Krankenkasse · Foto
 * (spec §9.12); below `sm` one stacked item per line (review G8).
 */
export function VerordnungenTable({ lines, onOpen }: { lines: VerordnungLine[]; onOpen: (line: VerordnungLine) => void }) {
  const narrow = useMediaQuery(NARROW_QUERY);

  if (narrow) {
    return (
      <ul aria-label="Verordnungen" className="-mx-5 divide-y divide-border-subtle">
        {lines.map((line) => {
          const rest = restText(line);
          const praxis = [line.arzt, line.krankenkasse].filter((value) => value.trim()).join(" · ");
          return (
            <li key={line.verordnung_id} className="flex flex-col gap-1 px-5 py-3">
              <div className="flex items-start gap-3">
                <PatientButton line={line} onOpen={onOpen} className="min-w-0 flex-1 truncate text-table" />
                <StatusBadge status={VERORDNUNG_STATUS[line.status]} icon />
              </div>
              <p className="text-label text-text-primary">{leistungText(line)}</p>
              <div className="flex items-center gap-3">
                <p className="min-w-0 flex-1 text-label text-text-secondary tabular-nums">
                  {zeitraumText(line.valid_from, line.valid_to)}
                  {rest && ` · ${rest}`}
                </p>
                {line.has_photo && <PhotoButton line={line} />}
              </div>
              {praxis && <p className="truncate text-label text-text-secondary">{praxis}</p>}
            </li>
          );
        })}
      </ul>
    );
  }

  return (
    <Table flush containerClassName="border-y-0">
      <TableHeader>
        <TableRow>
          <TableHead className="px-3 whitespace-nowrap">Patient</TableHead>
          <TableHead className="px-3 whitespace-nowrap">Leistung</TableHead>
          <TableHead className="px-3 whitespace-nowrap">Häufigkeit</TableHead>
          <TableHead className="px-3 whitespace-nowrap">Gültig</TableHead>
          <TableHead className="px-3 whitespace-nowrap">Status</TableHead>
          <TableHead className="px-3 whitespace-nowrap">Arzt</TableHead>
          <TableHead className="px-3 whitespace-nowrap">Krankenkasse</TableHead>
          <TableHead className="px-3 text-right whitespace-nowrap">Foto</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {lines.map((line) => (
          <TableRow key={line.verordnung_id}>
            <TableCell className="px-3 align-middle">
              <PatientButton line={line} onOpen={onOpen} />
            </TableCell>
            <TableCell className="px-3 align-middle text-text-primary">{line.leistung}</TableCell>
            <TableCell className="px-3 align-middle whitespace-nowrap text-text-secondary">{dash(line.haeufigkeit)}</TableCell>
            <TableCell className="px-3 align-middle whitespace-nowrap tabular-nums">{zeitraumText(line.valid_from, line.valid_to)}</TableCell>
            <TableCell className="px-3 align-middle">
              <StatusCell line={line} />
            </TableCell>
            {/* Up to two lines, so the eight columns fit at 1440 px without cutting the names short. */}
            <TableCell className="max-w-36 min-w-28 px-3 align-middle whitespace-normal text-text-secondary">
              <span className="line-clamp-2 [overflow-wrap:anywhere]" title={line.arzt || undefined}>
                {dash(line.arzt)}
              </span>
            </TableCell>
            <TableCell className="max-w-36 min-w-28 px-3 align-middle whitespace-normal text-text-secondary">
              <span className="line-clamp-2 [overflow-wrap:anywhere]" title={line.krankenkasse || undefined}>
                {dash(line.krankenkasse)}
              </span>
            </TableCell>
            <TableCell className="px-3 text-right align-middle">
              <PhotoButton line={line} iconOnly />
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
