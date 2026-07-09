import { useState } from "react";
import { pageWrapper, title } from "../styles";
import { Card } from "../components/Card";
import { PrimaryButton } from "../components/PrimaryButton";
import ProcessingModal from "../components/ProcessingModal";
import {
  apiFetch,
  generateInvoicesAPI,
  markReadyAPI,
  markReadyLegacyAPI,
  regenerateInvoicesAPI,
} from "../api";
import { API_BASE_URL } from "../config";

interface ProcessStats {
  successful: number;
  failed: number;
  failedPatients: string[];
  total: number;
  isProcessing: boolean;
}

interface ProcessingState {
  isOpen: boolean;
  mode: string;
  message: string;
}

export default function NewAbrechnungProcessScreen({
  activeFile,
  abrechnungsmonat,
}: {
  activeFile: string | null;
  abrechnungsmonat: string;
}) {
  const [loading, setLoading] = useState(false);
  const [processingModal, setProcessingModal] = useState<ProcessingState>({
    isOpen: false,
    mode: "",
    message: "",
  });
  const [stats, setStats] = useState<ProcessStats>({
    successful: 0,
    failed: 0,
    failedPatients: [],
    total: 0,
    isProcessing: false,
  });

  const ensureReadyForProcess = () => {
    if (!activeFile) {
      alert("❌ Bitte zuerst eine PDF hochladen!");
      return false;
    }
    if (!abrechnungsmonat) {
      alert("❌ Bitte Abrechnungsmonat eingeben!");
      return false;
    }
    return true;
  };

  const getModeLabel = (mode: string): string => {
    const labels: Record<string, string> = {
      sgbxi: "SGBXI",
      sgbv: "SGBV (Pflegekonto 4092)",
      verhinderungspflege: "Verhinderungspflege (Pflegekonto 4050)",
      entleistung: "Entlastungsleistung",
    };
    return labels[mode] || mode;
  };

  async function processMode(mode: "sgbxi" | "sgbv" | "verhinderungspflege" | "entleistung") {
    if (!ensureReadyForProcess()) return;
    
    setLoading(true);
    setProcessingModal({
      isOpen: true,
      mode: getModeLabel(mode),
      message: "Verarbeitung wird gestartet...",
    });
    setStats({ successful: 0, failed: 0, failedPatients: [], total: 0, isProcessing: true });
    
    try {
      const res = await apiFetch(`${API_BASE_URL}/process_pdf`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ file_name: activeFile, abrechnungsmonat, mode }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || data.message || "Fehler beim Verarbeiten.");
      
      // Update stats with response data
      setStats({
        successful: data.imported_chunks || 0,
        failed: data.failed_chunks || 0,
        failedPatients: data.failed_patients || [],
        total: (data.imported_chunks || 0) + (data.failed_chunks || 0),
        isProcessing: false,
      });
      
      // Close modal and show success
      setProcessingModal((prev) => ({ ...prev, isOpen: false }));
      alert(`✅ ${getModeLabel(mode)} verarbeitet: ${data.imported_chunks} erfolgreich`);
    } catch (e: any) {
      setProcessingModal((prev) => ({ ...prev, isOpen: false }));
      alert("❌ Fehler beim Verarbeiten: " + e.message);
      setStats((prev) => ({ ...prev, isProcessing: false }));
    } finally {
      setLoading(false);
    }
  }

  async function markReady(onlyPositive = false) {
    if (!abrechnungsmonat) return alert("❌ Bitte Abrechnungsmonat eingeben!");
    try {
      const data = await markReadyAPI(abrechnungsmonat, onlyPositive);
      alert(`✅ Markiert (new logic): ${data.updated} Rechnungen in ${abrechnungsmonat}`);
    } catch (e: any) {
      alert("❌ Fehler: " + e.message);
    }
  }

  async function markReadyLegacy(onlyPositive = false) {
    if (!abrechnungsmonat) return alert("❌ Bitte Abrechnungsmonat eingeben!");
    try {
      const data = await markReadyLegacyAPI(abrechnungsmonat, onlyPositive);
      alert(`✅ Markiert (legacy logic): ${data.updated} Rechnungen in ${abrechnungsmonat}`);
    } catch (e: any) {
      alert("❌ Fehler: " + e.message);
    }
  }

  async function generateInvoices() {
    if (!abrechnungsmonat) return alert("❌ Bitte Abrechnungsmonat eingeben!");
    try {
      const data = await generateInvoicesAPI(abrechnungsmonat);
      alert(
        `🖨️ Rechnungen erstellt: ${data.generated}/${data.total_cases} für ${data.abrechnungsmonat}` +
          (data.failed ? `, Fehler: ${data.failed}` : "")
      );
    } catch (e: any) {
      alert("❌ Fehler beim Generieren: " + e.message);
    }
  }

  async function regenerateInvoices() {
    if (!abrechnungsmonat) return alert("❌ Bitte Abrechnungsmonat eingeben!");
    try {
      const data = await regenerateInvoicesAPI(abrechnungsmonat);
      alert(
        `🔁 Rechnungen neu erstellt: ${data.generated}/${data.total_cases} für ${data.abrechnungsmonat}` +
          (data.failed ? `, Fehler: ${data.failed}` : "")
      );
    } catch (e: any) {
      alert("❌ Fehler beim Neu-Generieren: " + e.message);
    }
  }

  const resetStats = () => {
    setStats({ successful: 0, failed: 0, failedPatients: [], total: 0, isProcessing: false });
  };

  return (
    <div style={pageWrapper}>
      {/* Processing Modal - Blocks all interaction */}
      <ProcessingModal
        open={processingModal.isOpen}
        title={`${processingModal.mode} wird verarbeitet...`}
        message={processingModal.message}
        isIndeterminate={true}
      />

      <Card>
        <h2 style={title}>Verarbeitung starten</h2>

        <PrimaryButton onClick={() => processMode("sgbxi")} disabled={loading}>
          🔍 SGBXI 
        </PrimaryButton>

        <PrimaryButton onClick={() => processMode("sgbv")} disabled={loading}>
          📋 SGBV 
        </PrimaryButton>

        <PrimaryButton onClick={() => processMode("verhinderungspflege")} disabled={loading}>
          🏖️ Verhinderungspflege
        </PrimaryButton>

        <PrimaryButton onClick={() => processMode("entleistung")} disabled={loading}>
          🔍 Entlastungsleistung 
        </PrimaryButton>

        <PrimaryButton onClick={() => markReady(false)}>
          ✅ Markieren (new logic - yearly cumulative)
        </PrimaryButton>

        <PrimaryButton onClick={() => markReadyLegacy(false)}>
          ✅ Markieren (legacy logic - &gt;125 EUR/month)
        </PrimaryButton>

        <PrimaryButton onClick={generateInvoices} disabled={loading}>
          🖨️ Rechnungen generieren
        </PrimaryButton>

        <PrimaryButton onClick={regenerateInvoices} disabled={loading}>
          🔁 Rechnungen neu generieren
        </PrimaryButton>

        {/* Processing Counter */}
        {stats.total > 0 && (
          <div
            style={{
              marginTop: 16,
              background: "white",
              border: "2px solid #00897B",
              borderRadius: 8,
              padding: 16,
              fontFamily: "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, 'Liberation Mono', 'Courier New', monospace",
              fontSize: 14,
              color: "#222",
              lineHeight: 1.6,
            }}
          >
            <div style={{ marginBottom: 8 }}>
              <strong>✅ Erfolgreich:</strong> {stats.successful}/{stats.total}
            </div>
            <div style={{ marginBottom: 8 }}>
              <strong>❌ Fehler:</strong> {stats.failed}/{stats.total}
            </div>
            {stats.failedPatients.length > 0 && (
              <div style={{ marginTop: 8, paddingTop: 8, borderTop: "1px solid #ddd" }}>
                <strong>Fehlgeschlagene Patienten:</strong>
                <ul style={{ margin: "8px 0", paddingLeft: 20 }}>
                  {stats.failedPatients.slice(0, 5).map((patient, idx) => (
                    <li key={idx}>{patient}</li>
                  ))}
                  {stats.failedPatients.length > 5 && (
                    <li>... und {stats.failedPatients.length - 5} weitere</li>
                  )}
                </ul>
              </div>
            )}
          </div>
        )}

        {stats.total > 0 && (
          <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
            <PrimaryButton onClick={resetStats}>🔄 Zurücksetzen</PrimaryButton>
          </div>
        )}
      </Card>
    </div>
  );
}
