"use client";

import { useState, useCallback } from "react";
import { useDropzone } from "react-dropzone";
import { toast } from "sonner";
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
        toast.error("Bitte Abrechnungsmonat im Format MMYYYY eingeben (z.B. 092025).");
        return;
      }

      const file = accepted[0];
      setUploading(true);
      try {
        const data = await uploadPdfAPI(file, abrechnungsmonat);
        onUploaded(data.filename ?? file.name);
      } catch (e) {
        toast.error(e instanceof Error ? e.message : "Netzwerk-/Serverfehler beim Upload.");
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
        "flex cursor-pointer flex-col items-center gap-2 rounded-lg border-2 border-dashed p-10 text-center transition-colors",
        isDragActive ? "border-primary bg-primary/5" : "border-muted-foreground/25",
        uploading && "cursor-progress opacity-70"
      )}
    >
      <input {...getInputProps()} />
      <UploadCloud className="h-8 w-8 text-muted-foreground" />
      <p className="text-sm text-muted-foreground">Ziehen Sie eine PDF hierher oder klicken Sie zum Hochladen</p>
      {uploading && <div className="text-xs text-muted-foreground">Datei wird hochgeladen …</div>}
    </div>
  );
}
