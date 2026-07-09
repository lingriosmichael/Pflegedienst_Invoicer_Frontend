import { useState, useCallback } from "react";
import { useDropzone } from "react-dropzone";
import { apiFetch } from "../api";
import { API_BASE_URL } from "../config";

type Props = {
  abrechnungsmonat: string;                
  onUploaded: (serverFileName: string) => void;
};

export function PDFUploader({ abrechnungsmonat, onUploaded }: Props) {
  const [uploading, setUploading] = useState(false);

  const onDrop = useCallback(async (accepted: File[]) => {
    if (!accepted.length) return;

    // optional: enforce MMYYYY before uploading
    if (!/^((0[1-9])|(1[0-2]))\d{4}$/.test(abrechnungsmonat)) {
      alert("Bitte Abrechnungsmonat im Format MMYYYY eingeben (z.B. 092025).");
      return;
    }

    const file = accepted[0];
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("abrechnungsmonat", abrechnungsmonat);

      const res = await apiFetch(`${API_BASE_URL}/upload_pdf`, {
        method: "POST",
        body: fd,
      });

      const data = await res.json();
      console.log("Uploader response:", data);

      if (!res.ok || data.error) {
        alert(data.error || data.message || "Upload fehlgeschlagen.");
        return;
      }

      const serverName = data.file_name ?? data.filename ?? file.name;
      onUploaded(serverName);  // <- sets activeFile in parent (your screen)
    } catch (e) {
      console.error(e);
      alert("Netzwerk-/Serverfehler beim Upload.");
    } finally {
      setUploading(false);
    }
  }, [abrechnungsmonat, onUploaded]);

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    multiple: false,
    accept: { "application/pdf": [".pdf"] },
  });

  return (
    <div
      {...getRootProps()}
      style={{
        border: "2px dashed #00897B",
        borderRadius: 12,
        padding: 40,
        textAlign: "center",
        cursor: uploading ? "progress" : "pointer",
        background: isDragActive ? "#e0f2f1" : "#f9f9f9",
        opacity: uploading ? 0.7 : 1,
      }}
    >
      <input {...getInputProps()} />
      <p style={{ margin: 0 }}>
        📄 Ziehen Sie eine PDF hierher oder klicken Sie zum Hochladen
      </p>
      {uploading && (
        <div style={{ marginTop: 10, fontSize: 12, color: "#00695C" }}>
          Datei wird hochgeladen …
        </div>
      )}
    </div>
  );
}