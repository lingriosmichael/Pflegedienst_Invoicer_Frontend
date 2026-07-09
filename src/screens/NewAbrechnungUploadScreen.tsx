import { pageWrapper, title } from "../styles";
import { Card } from "../components/Card";
import { PrimaryButton } from "../components/PrimaryButton";
import { PDFUploader } from "../components/PDFUploader";
import { NavFn } from "../types";
import { apiFetch } from "../api";
import { API_BASE_URL } from "../config";

export default function NewAbrechnungUploadScreen({
  activeFile,
  abrechnungsmonat,
  setAbrechnungsmonat,
  setActiveFile,
  onGo,
}: {
  activeFile: string | null;
  abrechnungsmonat: string;
  setAbrechnungsmonat: (v: string) => void;
  setActiveFile: (f: string) => void;
  onGo: NavFn;
}) {
  const handleFileUploaded = (name: string) => {
    setActiveFile(name);
  };

  const monthOk = /^((0[1-9])|(1[0-2]))\d{4}$/.test(abrechnungsmonat);
  const canContinue = Boolean(activeFile) && monthOk;

  const handleWeiter = async () => {
    if (!canContinue || !activeFile) return;
    try {
      const res = await apiFetch(`${API_BASE_URL}/prepare_pdf`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          file_name: activeFile,
          abrechnungsmonat,
          mode: "prepare", // unused, but satisfies model
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || "Fehler bei prepare_pdf");
      alert(`✅ Datei vorbereitet: ${data.imported_chunks} Abschnitte gefunden`);
      onGo("new_abrechnung_process");
    } catch (e: any) {
      alert("❌ Fehler beim Vorbereiten: " + e.message);
    }
  };

  return (
    <div style={pageWrapper}>
      <Card>
        <h2 style={title}>Neue Abrechnung</h2>

        <input
          type="text"
          placeholder="Abrechnungsmonat (z.B. 092025)"
          value={abrechnungsmonat}
          onChange={(e) =>
            setAbrechnungsmonat(e.target.value.replace(/\s+/g, ""))
          }
          style={{
            width: "100%",
            padding: 10,
            margin: "20px 0",
            border: "2px solid #00897B",
            borderRadius: 8,
            textAlign: "center",
          }}
        />
        {!monthOk && abrechnungsmonat.length > 0 && (
          <div style={{ color: "#c62828", fontSize: 12, marginBottom: 10 }}>
            Format: MMYYYY (z.B. 092025)
          </div>
        )}

        <PDFUploader
          abrechnungsmonat={abrechnungsmonat}
          onUploaded={handleFileUploaded}
        />

        {activeFile && (
          <div style={{ color: "#00695C", fontSize: 13, marginTop: 10 }}>
            ✅ Datei: <strong>{activeFile}</strong>
          </div>
        )}

        <PrimaryButton
          disabled={!canContinue}
          style={{
            marginTop: 20,
            opacity: canContinue ? 1 : 0.6,
            cursor: canContinue ? "pointer" : "not-allowed",
            pointerEvents: canContinue ? "auto" : "none",
          }}
          onClick={handleWeiter}
        >
          Weiter →
        </PrimaryButton>
      </Card>
    </div>
  );
}

