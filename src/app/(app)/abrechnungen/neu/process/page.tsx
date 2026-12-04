"use client";

import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { useNewAbrechnung } from "../new-abrechnung-context";
import {
  issueAllSgbxiInvoicesAPI,
  prepareSgbxiInvoicesAPI,
  processPdfAPI,
  retryFailedImportAPI,
  type ImportFailure,
  type LateBlockConflict,
  type SgbxiInvoiceCandidate,
} from "@/lib/api";
import { LateBlockConflictList } from "@/components/late-block-conflict-list";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { ProcessingModal } from "@/components/processing-modal";
import { ImportFailureList } from "@/components/import-failure-list";

type Mode = "sgbxi" | "sgbv" | "verhinderungspflege" | "entleistung";

const MODE_LABELS: Record<Mode, string> = {
  sgbxi: "SGBXI",
  sgbv: "SGBV (Pflegekonto 4092)",
  verhinderungspflege: "Verhinderungspflege (Pflegekonto 4050)",
  entleistung: "Entlastungsleistung",
};

interface ProcessStats {
  successful: number;
  duplicates: number;
  failed: number;
  failures: ImportFailure[];
  total: number;
}

export default function NewAbrechnungProcessPage() {
  const searchParams = useSearchParams();
  const { activeFile, abrechnungsmonat } = useNewAbrechnung();
  const currentFile = activeFile ?? searchParams.get("file");
  const currentMonth = abrechnungsmonat || searchParams.get("month") || "";
  const [loading, setLoading] = useState(false);
  const [modalMode, setModalMode] = useState<string | null>(null);
  const [retryImport, setRetryImport] = useState<{ id: string; mode: Mode } | null>(null);
  const [stats, setStats] = useState<ProcessStats | null>(null);
  const [candidates, setCandidates] = useState<SgbxiInvoiceCandidate[] | null>(null);
  const [lateBlockConflicts, setLateBlockConflicts] = useState<LateBlockConflict[]>([]);
  const [preparingInvoices, setPreparingInvoices] = useState(false);
  const [issuing, setIssuing] = useState(false);

  const ensureReady = () => {
    if (!currentFile) {
      toast.error("Bitte zuerst eine PDF hochladen!");
      return false;
    }
    if (!currentMonth) {
      toast.error("Bitte Abrechnungsmonat eingeben!");
      return false;
    }
    return true;
  };

  const processMode = async (mode: Mode, retry = false) => {
    if (!ensureReady() || !currentFile) return;

    setLoading(true);
    setModalMode(MODE_LABELS[mode]);
    setStats(null);

    try {
      const data = retry && retryImport
        ? await retryFailedImportAPI(retryImport.id, mode)
        : await processPdfAPI({ file_name: currentFile, abrechnungsmonat: currentMonth, mode });
      const successful = data.committed;
      const failed = data.failed;
      setRetryImport(failed ? { id: data.import_id, mode } : null);
      setStats({ successful, duplicates: data.duplicates, failed, failures: data.failures, total: data.attempted });
      if (failed > 0) {
        toast.warning(`${MODE_LABELS[mode]}: ${successful} verarbeitet, ${failed} fehlgeschlagen`);
      } else {
        toast.success(`${successful} gespeichert, ${data.duplicates} bereits vorhanden`);
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Fehler beim Verarbeiten.");
    } finally {
      setLoading(false);
      setModalMode(null);
    }
  };

  const prepareAllSgbxiInvoices = async () => {
    if (!ensureReady()) return;
    setPreparingInvoices(true);
    try {
      const prepared = await prepareSgbxiInvoicesAPI(currentMonth);
      setCandidates(prepared.candidates);
      setLateBlockConflicts(prepared.late_block_conflicts ?? []);
      toast.success(`${prepared.candidates.length} SGB-XI-Fälle für die Rechnung markiert`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Fehler beim Markieren der SGB-XI-Fälle.");
    } finally {
      setPreparingInvoices(false);
    }
  };

  const issueAllSgbxiInvoices = async () => {
    setIssuing(true);
    try {
      const result = await issueAllSgbxiInvoicesAPI(currentMonth);
      if (result.failed) {
        toast.warning(`${result.generated} erstellt, ${result.failed} fehlgeschlagen`);
      } else {
        toast.success(`${result.generated} SGB-XI-Rechnungen erstellt`);
        setCandidates([]);
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Fehler beim Erstellen der SGB-XI-Rechnungen.");
    } finally {
      setIssuing(false);
    }
  };

  return (
    <div className="mx-auto flex max-w-xl flex-col gap-6">
      <Card>
        <CardHeader>
          <CardTitle>Abrechnung verarbeiten</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          {(!currentFile || !currentMonth) && (
            <Alert variant="destructive">
              <AlertDescription>
                Keine Datei/Monat gesetzt. Bitte zuerst eine PDF hochladen.
              </AlertDescription>
            </Alert>
          )}

          <div className="flex flex-col gap-3">
            {(Object.keys(MODE_LABELS) as Mode[]).map((mode) => (
              <Button
                key={mode}
                variant="outline"
                disabled={loading || issuing}
                onClick={() => processMode(mode)}
              >
                {MODE_LABELS[mode]}
              </Button>
            ))}
          </div>

          {retryImport && (
            <Button variant="outline" disabled={loading} onClick={() => processMode(retryImport.mode, true)}>
              Fehlgeschlagene Datensätze erneut versuchen
            </Button>
          )}
          {stats && (
            <div className="rounded-md border p-4 text-sm">
              <p>
                Erfolgreich: <span className="font-medium">{stats.successful}</span>
              </p>
              <p>Bereits vorhanden: <span className="font-medium">{stats.duplicates}</span></p>
              <p className={stats.failed > 0 ? "text-destructive" : undefined}>
                Fehlgeschlagen: <span className="font-medium">{stats.failed}</span>
              </p>
              {stats.failed > 0 && <ImportFailureList failures={stats.failures} />}
            </div>
          )}

          <section className="flex flex-col gap-3 border-t pt-5" aria-labelledby="sgbxi-invoice-title">
              <div>
                <h2 id="sgbxi-invoice-title" className="font-medium">SGB-XI-Rechnungen erstellen</h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  Alle importierten SGB-XI-Fälle dieses Monats werden gemeinsam vorbereitet und erstellt. Entlastungsleistung wird ausschließlich nach einer bestätigten RZH-Korrektur im RZH-Abgleich einzeln abgerechnet.
                </p>
              </div>
              <Button disabled={loading || preparingInvoices || issuing || !currentFile || !currentMonth} onClick={prepareAllSgbxiInvoices}>
                {preparingInvoices ? "SGB-XI-Fälle werden markiert…" : "Alle hochgeladenen SGB-XI-Fälle markieren"}
              </Button>
              <Button
                variant="secondary"
                disabled={loading || preparingInvoices || issuing || candidates === null || candidates.length === 0}
                onClick={issueAllSgbxiInvoices}
              >
                {issuing ? "Rechnungen werden erstellt…" : "Alle SGB-XI-Rechnungen generieren"}
              </Button>
              {candidates !== null && (
                <p className="rounded-md border p-3 text-sm text-muted-foreground">
                  {candidates.length === 0
                    ? "Für diesen Monat liegen keine offenen SGB-XI-Rechnungen vor."
                    : `${candidates.length} SGB-XI-Rechnungen sind markiert und können jetzt generiert werden.`}
                </p>
              )}
              <LateBlockConflictList conflicts={lateBlockConflicts} />
            </section>
        </CardContent>
      </Card>

      <ProcessingModal
        open={loading}
        title={modalMode || "Verarbeitung"}
        message={`${modalMode ?? ""} wird verarbeitet...`}
      />
    </div>
  );
}
