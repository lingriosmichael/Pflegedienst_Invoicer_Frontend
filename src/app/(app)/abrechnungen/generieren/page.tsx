"use client";

import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import { CheckCircle2, CircleCheck, FileText, Loader2 } from "lucide-react";
import { toast } from "@/lib/toast";
import {
  issueAllSgbxiInvoicesAPI,
  prepareSgbxiInvoicesAPI,
  type LateBlockConflict,
  type SgbxiInvoiceCandidate,
} from "@/lib/api";
import { LateBlockConflictList } from "@/components/late-block-conflict-list";
import { ServicePacketBlockAlert } from "@/components/invoices/service-packet-block-alert";
import { parsePacketBlock, type PacketBlock } from "@/lib/service-packet";
import { isValidBillingMonth } from "@/lib/utils";
import { formatEuro, formatPeriod } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

function GenerateInvoices() {
  // Links from "Monat abschließen" and the Übersicht carry the month (spec U7).
  const monatParam = useSearchParams().get("monat");
  const [abrechnungsmonat, setAbrechnungsmonat] = useState(() => (monatParam && isValidBillingMonth(monatParam) ? monatParam : ""));
  const [markingReady, setMarkingReady] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [lastReadyCount, setLastReadyCount] = useState<number | null>(null);
  const [lastFailedCount, setLastFailedCount] = useState(0);
  const [lastGeneratedCount, setLastGeneratedCount] = useState<number | null>(null);
  const [candidates, setCandidates] = useState<SgbxiInvoiceCandidate[]>([]);
  const [lateBlockConflicts, setLateBlockConflicts] = useState<LateBlockConflict[]>([]);
  // A Leistungspaket decision is missing: stays on the page until the next successful run.
  const [packetBlock, setPacketBlock] = useState<{ block: PacketBlock; month: string } | null>(null);

  /** True when the error was the Leistungspaket block (shown inline, not as a toast). */
  const showPacketBlock = (e: unknown): boolean => {
    const block = parsePacketBlock(e instanceof Error ? e.message : null);
    setPacketBlock(block ? { block, month: abrechnungsmonat } : null);
    return !!block;
  };

  const monthOk = isValidBillingMonth(abrechnungsmonat);
  // A3: what all listed invoices ask patients to pay, summed in cents.
  const totalCents = candidates.reduce((sum, candidate) => sum + Math.round(candidate.patient_pays * 100), 0);
  const countLabel = `${candidates.length} ${candidates.length === 1 ? "Rechnung" : "Rechnungen"}`;

  const handleMarkReady = async () => {
    if (!monthOk) {
      toast.error("Bitte geben Sie den Abrechnungsmonat im Format MMJJJJ ein.");
      return;
    }

    setMarkingReady(true);
    try {
      const data = await prepareSgbxiInvoicesAPI(abrechnungsmonat);
      setCandidates(data.candidates);
      setLateBlockConflicts(data.late_block_conflicts ?? []);
      setLastReadyCount(data.created);
      setPacketBlock(null);
      toast.success(`${data.candidates.length} SGB-XI-Rechnungen bereit.`);
    } catch (e) {
      if (showPacketBlock(e)) return;
      toast.error(e instanceof Error ? e.message : "Die Rechnungsentwürfe konnten nicht angelegt werden.");
    } finally {
      setMarkingReady(false);
    }
  };

  const handleGenerateInvoices = async () => {
    if (!monthOk) {
      toast.error("Bitte geben Sie den Abrechnungsmonat im Format MMJJJJ ein.");
      return;
    }

    setGenerating(true);
    try {
      const data = await issueAllSgbxiInvoicesAPI(abrechnungsmonat);
      setLastGeneratedCount(data.generated ?? 0);
      setLastFailedCount(data.failed ?? 0);
      setPacketBlock(null);
      if (data.failed) {
        toast.warning(`${data.generated} Rechnungen erstellt, ${data.failed} von ${data.total_cases} nicht.`);
      } else {
        toast.success(`${data.generated} Rechnungen erstellt.`);
      }
      if (!data.failed) {
        setCandidates([]);
      }
    } catch (e) {
      if (showPacketBlock(e)) return;
      toast.error(e instanceof Error ? e.message : "Die SGB-XI-Rechnungen konnten nicht erstellt werden.");
    } finally {
      setGenerating(false);
    }
  };

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-8">
      <PageHeader
        title="Rechnungen ausstellen"
        description="SGB-XI-Rechnungen eines Abrechnungsmonats gemeinsam vorbereiten und erstellen."
      />
      <Card>
        <CardContent className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <Label htmlFor="month">Abrechnungsmonat</Label>
            <Input
              id="month"
              placeholder="z.B. 092025"
              value={abrechnungsmonat}
              onChange={(e) => setAbrechnungsmonat(e.target.value.replace(/\s+/g, ""))}
              className="text-center"
            />
            {!monthOk && abrechnungsmonat.length > 0 && (
              <p className="text-label text-danger-foreground">Format: MMJJJJ (z. B. 092025)</p>
            )}
          </div>

          <div className="flex flex-col gap-3">
            <Button
              type="button"
              onClick={handleMarkReady}
              disabled={!monthOk || markingReady || generating}
              className="w-full"
            >
              {markingReady ? <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> : <CheckCircle2 strokeWidth={1.75} aria-hidden="true" />}
              SGB-XI-Rechnungen laden
            </Button>

            <Button
              type="button"
              variant="secondary"
              onClick={handleGenerateInvoices}
              disabled={!monthOk || generating || markingReady || candidates.length === 0}
              className="w-full"
            >
              {generating ? <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> : <FileText strokeWidth={1.75} aria-hidden="true" />}
              Alle SGB-XI-Rechnungen erstellen ({candidates.length})
            </Button>
          </div>

          {lastReadyCount !== null && candidates.length === 0 && (
            <EmptyState
              variant="inline"
              icon={CircleCheck}
              title={
                lastGeneratedCount !== null && lastFailedCount === 0
                  ? "Alle SGB-XI-Rechnungen dieses Monats sind erstellt."
                  : "Für diesen Abrechnungsmonat liegen keine offenen SGB-XI-Rechnungen vor."
              }
            />
          )}

          {packetBlock && <ServicePacketBlockAlert block={packetBlock.block} month={packetBlock.month} />}

          <LateBlockConflictList conflicts={lateBlockConflicts} />

          {candidates.length > 0 && (
            <div className="overflow-hidden rounded-lg border border-border-default" aria-live="polite">
              <div className="border-b bg-surface-subtle px-4 py-3 text-table text-text-secondary">
                Alle aufgeführten SGB-XI-Rechnungen werden zusammen erstellt. Entlastungsleistungen werden ausschließlich nach bestätigter RZH-Korrektur im RZH-Abgleich einzeln erstellt.
              </div>
              <div className="flex items-baseline justify-between gap-3 border-b px-4 py-2 text-label text-text-secondary">
                <span>Patient</span>
                <span>Rechnungsbetrag</span>
              </div>
              <ul className="divide-y">
                {candidates.map((candidate) => (
                    <li key={candidate.billing_detail_id}>
                      <div className="flex items-start gap-3 p-4">
                        <span className="min-w-0 flex-1">
                          <span className="block font-medium text-text-primary">{candidate.patient_name}</span>
                          <span className="block text-table text-text-secondary tabular-nums">
                            {candidate.period_start_date || candidate.period_end_date
                              ? formatPeriod(candidate.period_start_date, candidate.period_end_date)
                              : candidate.service_period}
                          </span>
                          {candidate.service_packet_amount > 0 && (
                            <span className="block text-caption text-text-secondary">inkl. 40,00 € Leistungspaket</span>
                          )}
                        </span>
                        <span className="whitespace-nowrap font-medium tabular-nums">
                          {formatEuro(candidate.patient_pays)}
                        </span>
                      </div>
                    </li>
                ))}
              </ul>
              <div className="flex items-baseline justify-between gap-3 border-t bg-surface-subtle px-4 py-3 font-semibold text-text-primary">
                <span>Summe · {countLabel}</span>
                <span className="whitespace-nowrap tabular-nums">{formatEuro(totalCents / 100)}</span>
              </div>
            </div>
          )}

          {(lastReadyCount !== null || lastGeneratedCount !== null) && (
            <div className="rounded-lg border border-border-default p-4 text-table">
              {lastReadyCount !== null && <p>Vorbereitet: <span className="font-medium tabular-nums">{lastReadyCount}</span></p>}
              {lastGeneratedCount !== null && <p>Erstellt: <span className="font-medium tabular-nums">{lastGeneratedCount}</span></p>}
              {lastFailedCount > 0 && (
                <p role="alert" className="text-danger-foreground">
                  Nicht erstellt: <span className="font-medium tabular-nums">{lastFailedCount}</span>. Beim erneuten
                  Erstellen bleiben die vorhandenen Rechnungsnummern erhalten.
                </p>
              )}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

export default function GenerateInvoicesPage() {
  // useSearchParams needs a Suspense boundary for the static build.
  return (
    <Suspense fallback={null}>
      <GenerateInvoices />
    </Suspense>
  );
}
