"use client";

import { useState } from "react";
import { toast } from "sonner";
import { useNewAbrechnung } from "../new-abrechnung-context";
import { processPdfAPI } from "@/lib/api";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { ProcessingModal } from "@/components/processing-modal";

type Mode = "sgbxi" | "sgbv" | "verhinderungspflege" | "entleistung";

const MODE_LABELS: Record<Mode, string> = {
  sgbxi: "SGBXI",
  sgbv: "SGBV (Pflegekonto 4092)",
  verhinderungspflege: "Verhinderungspflege (Pflegekonto 4050)",
  entleistung: "Entlastungsleistung",
};

interface ProcessStats {
  successful: number;
  failed: number;
  failedPatients: string[];
  total: number;
}

export default function NewAbrechnungProcessPage() {
  const { activeFile, abrechnungsmonat } = useNewAbrechnung();
  const [loading, setLoading] = useState(false);
  const [modalMode, setModalMode] = useState<string | null>(null);
  const [stats, setStats] = useState<ProcessStats | null>(null);

  const ensureReady = () => {
    if (!activeFile) {
      toast.error("Bitte zuerst eine PDF hochladen!");
      return false;
    }
    if (!abrechnungsmonat) {
      toast.error("Bitte Abrechnungsmonat eingeben!");
      return false;
    }
    return true;
  };

  const processMode = async (mode: Mode) => {
    if (!ensureReady() || !activeFile) return;

    setLoading(true);
    setModalMode(MODE_LABELS[mode]);
    setStats(null);

    try {
      const data = await processPdfAPI({ file_name: activeFile, abrechnungsmonat, mode });
      const successful = data.imported_chunks || 0;
      const failed = 0;
      setStats({ successful, failed, failedPatients: [], total: successful + failed });
      toast.success(`${MODE_LABELS[mode]}: ${successful} Abschnitte verarbeitet`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Fehler beim Verarbeiten.");
    } finally {
      setLoading(false);
      setModalMode(null);
    }
  };

  return (
    <div className="mx-auto flex max-w-xl flex-col gap-6">
      <Card>
        <CardHeader>
          <CardTitle>Abrechnung verarbeiten</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          {(!activeFile || !abrechnungsmonat) && (
            <Alert variant="destructive">
              <AlertDescription>
                Keine Datei/Monat gesetzt. Bitte zuerst eine PDF hochladen.
              </AlertDescription>
            </Alert>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {(Object.keys(MODE_LABELS) as Mode[]).map((mode) => (
              <Button
                key={mode}
                variant="outline"
                disabled={loading}
                onClick={() => processMode(mode)}
              >
                {MODE_LABELS[mode]}
              </Button>
            ))}
          </div>

          {stats && (
            <div className="rounded-md border p-4 text-sm">
              <p>
                Erfolgreich: <span className="font-medium">{stats.successful}</span>
              </p>
              <p>
                Fehlgeschlagen: <span className="font-medium">{stats.failed}</span>
              </p>
            </div>
          )}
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
