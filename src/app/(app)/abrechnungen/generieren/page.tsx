"use client";

import { useState } from "react";
import { CheckCircle2, FileText, Loader2 } from "lucide-react";
import { toast } from "sonner";
import {
  issueAllSgbxiInvoicesAPI,
  prepareSgbxiInvoicesAPI,
  type LateBlockConflict,
  type SgbxiInvoiceCandidate,
} from "@/lib/api";
import { LateBlockConflictList } from "@/components/late-block-conflict-list";
import { isValidBillingMonth } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export default function GenerateInvoicesPage() {
  const [abrechnungsmonat, setAbrechnungsmonat] = useState("");
  const [markingReady, setMarkingReady] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [lastReadyCount, setLastReadyCount] = useState<number | null>(null);
  const [lastFailedCount, setLastFailedCount] = useState(0);
  const [lastGeneratedCount, setLastGeneratedCount] = useState<number | null>(null);
  const [candidates, setCandidates] = useState<SgbxiInvoiceCandidate[]>([]);
  const [lateBlockConflicts, setLateBlockConflicts] = useState<LateBlockConflict[]>([]);

  const monthOk = isValidBillingMonth(abrechnungsmonat);

  const handleMarkReady = async () => {
    if (!monthOk) {
      toast.error("Bitte Abrechnungsmonat im Format MMYYYY eingeben.");
      return;
    }

    setMarkingReady(true);
    try {
      const data = await prepareSgbxiInvoicesAPI(abrechnungsmonat);
      setCandidates(data.candidates);
      setLateBlockConflicts(data.late_block_conflicts ?? []);
      setLastReadyCount(data.created);
      toast.success(`${data.candidates.length} SGB-XI-Rechnungen bereit`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Fehler bei /mark_ready");
    } finally {
      setMarkingReady(false);
    }
  };

  const handleGenerateInvoices = async () => {
    if (!monthOk) {
      toast.error("Bitte Abrechnungsmonat im Format MMYYYY eingeben.");
      return;
    }

    setGenerating(true);
    try {
      const data = await issueAllSgbxiInvoicesAPI(abrechnungsmonat);
      setLastGeneratedCount(data.generated ?? 0);
      setLastFailedCount(data.failed ?? 0);
      if (data.failed) {
        toast.warning(`${data.generated} erstellt, ${data.failed} von ${data.total_cases} fehlgeschlagen`);
      } else {
        toast.success(`${data.generated} Rechnungen erstellt`);
      }
      if (!data.failed) {
        setCandidates([]);
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Fehler beim Erstellen der SGB-XI-Rechnungen");
    } finally {
      setGenerating(false);
    }
  };

  return (
    <Card className="mx-auto max-w-xl">
      <CardHeader>
        <CardTitle>SGB-XI-Rechnungen erstellen</CardTitle>
      </CardHeader>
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
            <p className="text-xs text-destructive">Format: MMYYYY (z.B. 092025)</p>
          )}
        </div>

        <div className="flex flex-col gap-3">
          <Button
            type="button"
            onClick={handleMarkReady}
            disabled={!monthOk || markingReady || generating}
            className="w-full"
          >
            {markingReady ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <CheckCircle2 className="mr-2 h-4 w-4" />}
            SGB-XI-Rechnungen laden
          </Button>

          <Button
            type="button"
            variant="secondary"
            onClick={handleGenerateInvoices}
            disabled={!monthOk || generating || markingReady || candidates.length === 0}
            className="w-full"
          >
            {generating ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <FileText className="mr-2 h-4 w-4" />}
            Alle SGB-XI-Rechnungen erstellen ({candidates.length})
          </Button>
        </div>

        <LateBlockConflictList conflicts={lateBlockConflicts} />

        {candidates.length > 0 && (
          <div className="overflow-hidden rounded-md border" aria-live="polite">
            <div className="border-b bg-muted/40 px-4 py-3 text-sm text-muted-foreground">
              Alle aufgeführten SGB-XI-Rechnungen werden zusammen erstellt. Entlastungsleistungen werden ausschließlich nach bestätigter RZH-Korrektur im RZH-Abgleich einzeln erstellt.
            </div>
            <ul className="divide-y">
              {candidates.map((candidate) => (
                  <li key={candidate.billing_detail_id}>
                    <div className="flex items-start gap-3 p-4">
                      <span className="min-w-0 flex-1">
                        <span className="block font-medium">{candidate.patient_name}</span>
                        <span className="block text-sm text-muted-foreground">{candidate.service_period}</span>
                        {candidate.service_packet_amount > 0 && (
                          <span className="block text-xs text-muted-foreground">inkl. 40,00 € Leistungspaket</span>
                        )}
                      </span>
                      <span className="whitespace-nowrap font-medium">
                        {candidate.invoice_total.toLocaleString("de-DE", { style: "currency", currency: "EUR" })}
                      </span>
                    </div>
                  </li>
              ))}
            </ul>
          </div>
        )}

        {(lastReadyCount !== null || lastGeneratedCount !== null) && (
          <div className="rounded-md border p-4 text-sm">
            {lastReadyCount !== null && <p>Vorbereitet: <span className="font-medium">{lastReadyCount}</span></p>}
            {lastGeneratedCount !== null && <p>Generiert: <span className="font-medium">{lastGeneratedCount}</span></p>}
            {lastFailedCount > 0 && (
              <p role="alert" className="text-destructive">
                Fehlgeschlagen: <span className="font-medium">{lastFailedCount}</span>. Erneutes Generieren
                verwendet vorhandene Rechnungsnummern.
              </p>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
