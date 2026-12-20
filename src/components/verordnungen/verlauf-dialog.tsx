"use client";

import { useQuery } from "@tanstack/react-query";
import { TriangleAlert } from "lucide-react";

import { getVerordnungVerlaufAPI, type VerordnungLine } from "@/lib/api";
import { messageOf } from "@/lib/error-text";
import { VERORDNUNG_STATUS, restText, zeitraumText } from "@/lib/verordnungen";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { StatusBadge } from "@/components/ui/status-badge";
import { PhotoButton, leistungText } from "@/components/verordnungen/verordnungen-table";

function VerlaufItem({ line }: { line: VerordnungLine }) {
  const praxis = [line.arzt, line.krankenkasse].filter((value) => value.trim()).join(" · ");
  const rest = line.current ? restText(line) : null;
  return (
    <li className="flex flex-col gap-1 py-3">
      <div className="flex items-start gap-3">
        <p className="min-w-0 flex-1 text-table font-medium text-text-primary">{leistungText(line)}</p>
        {line.current ? (
          <StatusBadge status={VERORDNUNG_STATUS[line.status]} icon />
        ) : (
          <StatusBadge tone="neutral">Ersetzt</StatusBadge>
        )}
      </div>
      <div className="flex items-center gap-3">
        <p className="min-w-0 flex-1 text-label text-text-secondary tabular-nums">
          {zeitraumText(line.valid_from, line.valid_to)}
          {rest && ` · ${rest}`}
        </p>
        {line.has_photo && <PhotoButton line={line} />}
      </div>
      {praxis && <p className="text-label text-text-secondary">{praxis}</p>}
    </li>
  );
}

/**
 * Row → the patient's lines incl. replaced ones (spec §9.12, AC 7), newest
 * start first as the backend sends them. Read-only.
 */
export function VerlaufDialog({
  line,
  open,
  onOpenChange,
}: {
  /** Kept after closing, so the dialog does not change while it fades out. */
  line: VerordnungLine | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const id = line?.verordnung_id ?? null;
  const { data, isPending, error, refetch, isFetching } = useQuery({
    queryKey: ["verordnungen", "verlauf", id],
    queryFn: () => getVerordnungVerlaufAPI(id as string),
    enabled: id !== null,
  });
  const name = data?.patient_name ?? line?.patient_name ?? "Verordnungen";
  const kvnr = data?.kvnr_masked ?? line?.kvnr_masked;

  return (
    <Dialog open={open && line !== null} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] grid-rows-[auto_minmax(0,1fr)_auto] sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{name}</DialogTitle>
          {kvnr && <DialogDescription className="text-label tabular-nums">Versichertennr. {kvnr}</DialogDescription>}
        </DialogHeader>
        <div className="-mx-5 overflow-y-auto px-5">
          {error ? (
            <div role="alert" className="flex flex-col items-start gap-3 py-3 text-table text-text-primary">
              <p className="flex items-center gap-2">
                <TriangleAlert className="size-4 shrink-0 text-danger-foreground" strokeWidth={1.75} aria-hidden="true" />
                {messageOf(error, "Die Verordnungen konnten nicht geladen werden.")}
              </p>
              <Button variant="outline" size="sm" onClick={() => refetch()} disabled={isFetching}>
                Erneut versuchen
              </Button>
            </div>
          ) : isPending ? (
            <ul aria-label="Verordnungen werden geladen" aria-busy="true" className="divide-y divide-border-subtle">
              {[0, 1, 2].map((index) => (
                <li key={index} className="flex flex-col gap-2 py-3">
                  <Skeleton className="h-4 w-48" />
                  <Skeleton className="h-3.5 w-40" />
                </li>
              ))}
            </ul>
          ) : (
            <ul aria-label={`Verordnungen von ${name}`} className="divide-y divide-border-subtle">
              {data.items.map((item) => (
                <VerlaufItem key={item.verordnung_id} line={item} />
              ))}
            </ul>
          )}
        </div>
        <DialogFooter showCloseButton />
      </DialogContent>
    </Dialog>
  );
}
