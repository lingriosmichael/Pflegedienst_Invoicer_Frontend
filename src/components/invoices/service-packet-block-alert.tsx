"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { TriangleAlert } from "lucide-react";

import { listPatientsAPI } from "@/lib/api";
import { formatBillingMonth } from "@/lib/format";
import { packetDisplay, patientPacketHref, type PacketBlock } from "@/lib/service-packet";
import { cn } from "@/lib/utils";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { StatusBadge } from "@/components/ui/status-badge";

const patientCount = (n: number) => (n === 1 ? "1 Patient" : `${n} Patienten`);

/**
 * The backend refuses to prepare or issue a month while a Leistungspaket
 * decision is missing (409). Shown inline until the next successful run:
 * patient names, each with a link to the field. Names come with the block
 * (structured 409, drafts list); the patient list fills in what is missing
 * and gives the packet state badges.
 */
export function ServicePacketBlockAlert({
  block,
  month,
  action = "laden Sie die Rechnungen danach erneut",
}: {
  block: PacketBlock;
  month: string;
  /** What to do after fixing the patients, e.g. "stellen Sie die Rechnungen danach aus". */
  action?: string;
}) {
  // Same cache as the patients page.
  const { data: patients, isLoading: patientsLoading, isError } = useQuery({
    queryKey: ["patients"],
    queryFn: () => listPatientsAPI().then((d) => d.patients || []),
  });
  const named = block.names ?? {};
  const byId = new Map((patients ?? []).map((p) => [String(p.id), p]));
  const monthLabel = formatBillingMonth(month, "long");
  const count = block.patientIds.length;

  const title =
    block.kind === "start_missing"
      ? `Leistungspaket: Angaben fehlen bei ${patientCount(count)}`
      : "Leistungspaket: Rechnung bereits ausgestellt";

  return (
    <Alert variant="warning" role="alert">
      <TriangleAlert strokeWidth={1.75} aria-hidden="true" />
      <AlertTitle>{title}</AlertTitle>
      <AlertDescription className="flex flex-col gap-3">
        {block.kind === "start_missing" ? (
          <p>
            Bei {count === 1 ? "diesem Patienten" : "diesen Patienten"} ist nicht festgelegt, ab welchem Monat (oder bis
            zu welchem Monat) das Leistungspaket berechnet wird. Solange das fehlt, können die SGB-XI-Rechnungen für{" "}
            {monthLabel} nicht ausgestellt werden. Es wurden keine Rechnungen ausgestellt. Öffnen Sie den Patienten, wählen
            Sie den Monat und {action}.
          </p>
        ) : (
          <p>
            Die SGB-XI-Rechnung für {monthLabel} ist bereits ausgestellt und enthält kein Leistungspaket, obwohl es in
            diesem Monat berechnet werden soll. Die Rechnung wird nicht geändert. Bitte klären Sie das als Korrektur.
          </p>
        )}

        <ul className="flex flex-col gap-2" aria-label="Betroffene Patienten">
          {block.patientIds.map((id) => {
            const patient = byId.get(id);
            const display = patient ? packetDisplay(patient) : null;
            const name = named[id] || patient?.name;
            const isLoading = !name && patientsLoading;
            return (
              <li
                key={id}
                className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-md border border-amber/30 bg-surface px-3 py-2 text-text-primary"
              >
                <span className="flex min-w-0 flex-wrap items-center gap-2">
                  {isLoading ? (
                    <Skeleton className="h-5 w-40" />
                  ) : (
                    <span className="font-medium">
                      {name || (isError ? "Name konnte nicht geladen werden" : "Patient nicht gefunden")}
                    </span>
                  )}
                  {display?.kind === "start_missing" && <StatusBadge tone="warning">Startmonat fehlt</StatusBadge>}
                  {display?.kind === "stop_missing" && <StatusBadge tone="warning">Endmonat fehlt</StatusBadge>}
                </span>
                <Link
                  href={patientPacketHref(id, month)}
                  className={cn(buttonVariants({ variant: "outline", size: "sm" }), "no-underline!")}
                  aria-label={name ? `Patient öffnen: ${name}` : undefined}
                >
                  Patient öffnen
                </Link>
              </li>
            );
          })}
        </ul>
      </AlertDescription>
    </Alert>
  );
}
