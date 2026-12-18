"use client";

import { useCallback } from "react";
import { useDropzone } from "react-dropzone";
import { Loader2, UploadCloud } from "lucide-react";

import { cn } from "@/lib/utils";
import { buttonVariants } from "@/components/ui/button";

type Props = {
  /** "Abrechnungsdatei für November 2026 hochladen" */
  title: string;
  /** Shown instead of the hint while uploading or preparing. */
  busyText?: string | null;
  disabled?: boolean;
  onFile: (file: File) => void;
  /** id of an inline error below the zone, for aria-describedby. */
  errorId?: string;
};

/**
 * Drop zone for the Abrechnungsdatei (PDF, max. 50 MB). Only picks the file;
 * the caller uploads it, so it can keep the file and show errors inline.
 * Keyboard: the zone is one tab stop; Enter or Space opens the file dialog.
 */
export function PdfDropZone({ title, busyText, disabled = false, onFile, errorId }: Props) {
  const busy = Boolean(busyText);
  const onDrop = useCallback(
    (accepted: File[], rejected: { file: File }[]) => {
      // Rejected files are passed on too: the caller explains in German what is wrong.
      const file = accepted[0] ?? rejected[0]?.file;
      if (file) onFile(file);
    },
    [onFile]
  );

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    multiple: false,
    disabled: disabled || busy,
    accept: { "application/pdf": [".pdf"] },
  });

  return (
    <div
      {...getRootProps({
        role: "button",
        "aria-label": `${title}. PDF, höchstens 50 MB.`,
        "aria-describedby": errorId,
        "aria-disabled": disabled || busy,
      })}
      className={cn(
        "flex min-h-40 cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed px-6 py-8 text-center transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-surface motion-reduce:transition-none",
        isDragActive ? "border-primary bg-primary-soft" : "border-border-strong hover:bg-surface-hover",
        (disabled || busy) && "cursor-default hover:bg-transparent",
        busy && "cursor-progress"
      )}
    >
      <input {...getInputProps()} />
      {busy ? (
        <Loader2 className="size-5 animate-spin text-primary motion-reduce:animate-none" strokeWidth={1.75} aria-hidden="true" />
      ) : (
        <UploadCloud className="size-5 text-primary" strokeWidth={1.75} aria-hidden="true" />
      )}
      <p className="text-title font-semibold text-text-primary">{title}</p>
      {/* M7: a visible button; the whole zone is the control, so this is only its face. */}
      {!busy && (
        <span aria-hidden="true" className={cn(buttonVariants({ variant: "outline", size: "sm" }), "my-1", disabled && "text-text-disabled")}>
          Datei auswählen
        </span>
      )}
      <p className="text-label text-text-secondary" role={busy ? "status" : undefined}>
        {busyText ?? "PDF, höchstens 50 MB"}
      </p>
    </div>
  );
}
