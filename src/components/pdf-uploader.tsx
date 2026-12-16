"use client";

import { useState, useCallback } from "react";
import { useDropzone } from "react-dropzone";
import { toast } from "@/lib/toast";
import { UploadCloud } from "lucide-react";
import { uploadPdfAPI } from "@/lib/api";
import { cn, isValidBillingMonth } from "@/lib/utils";

type Props = {
  abrechnungsmonat: string;
  onUploaded: (serverFileName: string) => void;
};

export function PdfUploader({ abrechnungsmonat, onUploaded }: Props) {
  const [uploading, setUploading] = useState(false);

  const onDrop = useCallback(
    async (accepted: File[]) => {
      if (!accepted.length) return;

      if (!isValidBillingMonth(abrechnungsmonat)) {
        toast.error("Bitte geben Sie den Abrechnungsmonat im Format MMJJJJ ein (z. B. 092025).");
        return;
      }

      const file = accepted[0];
      setUploading(true);
      try {
        const data = await uploadPdfAPI(file, abrechnungsmonat);
        onUploaded(data.filename ?? file.name);
      } catch (e) {
        toast.error(e instanceof Error ? e.message : "Die Datei konnte nicht hochgeladen werden. Bitte versuchen Sie es erneut.");
      } finally {
        setUploading(false);
      }
    },
    [abrechnungsmonat, onUploaded]
  );

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    multiple: false,
    accept: { "application/pdf": [".pdf"] },
  });

  return (
    <div
      {...getRootProps()}
      className={cn(
        "flex cursor-pointer flex-col items-center gap-2 rounded-lg border-2 border-dashed p-10 text-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-surface motion-reduce:transition-none",
        isDragActive ? "border-primary bg-primary-soft" : "border-border-strong hover:bg-surface-hover",
        uploading && "cursor-progress opacity-70"
      )}
    >
      <input {...getInputProps()} />
      <UploadCloud className="size-5 text-primary" strokeWidth={1.75} aria-hidden="true" />
      <p className="text-body text-text-secondary">Ziehen Sie die Abrechnungsdatei (PDF) hierher oder klicken Sie, um sie auszuwählen.</p>
      {uploading && <div className="text-table text-text-secondary" role="status">Datei wird hochgeladen…</div>}
    </div>
  );
}
