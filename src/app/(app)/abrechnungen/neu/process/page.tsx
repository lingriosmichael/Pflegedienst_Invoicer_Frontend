"use client";

import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { toast } from "@/lib/toast";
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
import { ServicePacketBlockAlert } from "@/components/invoices/service-packet-block-alert";
import { parsePacketBlock, type PacketBlock } from "@/lib/service-packet";
import { Card, CardContent } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { ProcessingModal } from "@/components/processing-modal";
import { ImportFailureList } from "@/components/import-failure-list";

type Mode = "sgbxi" | "sgbv" | "verhinderungspflege" | "entleistung";

// glossary-de.md §4: always "SGB\u00a0XI" with a non-breaking space.
const MODE_LABELS: Record<Mode, string> = {
  sgbxi: "SGB\u00a0XI",
  sgbv: "SGB\u00a0V (Pflegekonto 4092)",
  verhinderungspflege: "Verhinderungspflege (Pflegekonto 4050)",
  entleistung: "Entlastungsleistung (Pflegekonto 4064)",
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
  const [packetBlock, setPacketBlock] = useState<{ block: PacketBlock; month: string } | null>(null);
  const [preparingInvoices, setPreparingInvoices] = useState(false);
  const [issuing, setIssuing] = useState(false);

  const ensureReady = () => {
    if (!currentFile) {
      toast.error("Bitte laden Sie zuerst die Abrechnungsdatei hoch.");
      return false;
    }
    if (!currentMonth) {
      toast.error("Bitte wählen Sie den Abrechnungsmonat.");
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
        toast.warning(`${MODE_LABELS[mode]}: ${successful} übernommen, ${failed} nicht übernommen.`);
      } else {
        toast.success(`${successful} übernommen, ${data.duplicates} bereits vorhanden.`);
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Die Datei konnte nicht verarbeitet werden. Bitte versuchen Sie es erneut.");
    } finally {
      setLoading(false);
      setModalMode(null);
    }
  };

  /** True when the error was the Leistungspaket block (shown inline, not as a toast). */
  const showPacketBlock = (e: unknown): boolean => {
    const block = parsePacketBlock(e instanceof Error ? e.message : null);
    setPacketBlock(block ? { block, month: currentMonth } : null);
    return !!block;
  };

  const prepareAllSgbxiInvoices = async () => {
    if (!ensureReady()) return;
    setPreparingInvoices(true);
    try {
      const prepared = await prepareSgbxiInvoicesAPI(currentMonth);
      setCandidates(prepared.candidates);
      setLateBlockConflicts(prepared.late_block_conflicts ?? []);
      setPacketBlock(null);
      toast.success(`${prepared.candidates.length} SGB-XI-Fälle für die Rechnung markiert.`);
    } catch (e) {
      if (showPacketBlock(e)) return;
      toast.error(e instanceof Error ? e.message : "Die SGB-XI-Fälle konnten nicht markiert werden.");
    } finally {
      setPreparingInvoices(false);
    }
  };

  const issueAllSgbxiInvoices = async () => {
    setIssuing(true);
    try {
      const result = await issueAllSgbxiInvoicesAPI(currentMonth);
      setPacketBlock(null);
      if (result.failed) {
        toast.warning(`${result.generated} Rechnungen erstellt, ${result.failed} nicht.`);
      } else {
        toast.success(`${result.generated} SGB-XI-Rechnungen erstellt.`);
        setCandidates([]);
      }
    } catch (e) {
      if (showPacketBlock(e)) return;
      toast.error(e instanceof Error ? e.message : "Die SGB-XI-Rechnungen konnten nicht erstellt werden.");
    } finally {
      setIssuing(false);
    }
  };

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-8">
      <PageHeader
        title="Abrechnung verarbeiten"
        description="Schritt 2 von 2: Leistungen je Pflegekonto aus der Abrechnungsdatei übernehmen."
        back={{ href: "/abrechnungen/neu/upload", label: "Zurück zum Hochladen" }}
      />
      <Card>
        <CardContent className="flex flex-col gap-4">
          {(!currentFile || !currentMonth) && (
            <Alert variant="warning">
              <AlertDescription>
                Es ist keine Datei oder kein Abrechnungsmonat gewählt. Bitte laden Sie zuerst die Abrechnungsdatei hoch.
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
            <div className="rounded-lg border border-border-default p-4 text-table" aria-live="polite">
              <p>
                Übernommen: <span className="font-medium tabular-nums">{stats.successful}</span>
              </p>
              <p>Bereits vorhanden: <span className="font-medium tabular-nums">{stats.duplicates}</span></p>
              <p className={stats.failed > 0 ? "text-danger-foreground" : undefined}>
                Nicht übernommen: <span className="font-medium tabular-nums">{stats.failed}</span>
              </p>
              {stats.failed > 0 && <ImportFailureList failures={stats.failures} />}
            </div>
          )}

          <section className="flex flex-col gap-3 border-t pt-5" aria-labelledby="sgbxi-invoice-title">
              <div>
                <h2 id="sgbxi-invoice-title" className="text-title font-semibold text-text-primary">SGB-XI-Rechnungen erstellen</h2>
                <p className="mt-1 text-body text-text-secondary">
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
                {issuing ? "Rechnungen werden erstellt…" : "Alle SGB-XI-Rechnungen erstellen"}
              </Button>
              {candidates !== null && (
                <p className="rounded-lg border border-border-default p-3 text-table text-text-secondary" aria-live="polite">
                  {candidates.length === 0
                    ? "Für diesen Monat liegen keine offenen SGB-XI-Rechnungen vor."
                    : `${candidates.length} SGB-XI-Rechnungen sind markiert und können jetzt erstellt werden.`}
                </p>
              )}
              {packetBlock && <ServicePacketBlockAlert block={packetBlock.block} month={packetBlock.month} />}
              <LateBlockConflictList conflicts={lateBlockConflicts} />
            </section>
        </CardContent>
      </Card>

      <ProcessingModal
        open={loading}
        title={modalMode || "Verarbeitung"}
        message={`${modalMode ?? ""} wird verarbeitet…`}
      />
    </div>
  );
}
