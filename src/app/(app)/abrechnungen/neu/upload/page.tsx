"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { CheckCircle2 } from "lucide-react";
import { useNewAbrechnung } from "../new-abrechnung-context";
import { preparePdfAPI } from "@/lib/api";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { PdfUploader } from "@/components/pdf-uploader";

const MONTH_RE = /^((0[1-9])|(1[0-2]))\d{4}$/;

export default function NewAbrechnungUploadPage() {
  const router = useRouter();
  const { activeFile, setActiveFile, abrechnungsmonat, setAbrechnungsmonat } = useNewAbrechnung();
  const [submitting, setSubmitting] = useState(false);

  const monthOk = MONTH_RE.test(abrechnungsmonat);
  const canContinue = Boolean(activeFile) && monthOk;

  const handleWeiter = async () => {
    if (!canContinue || !activeFile) return;
    setSubmitting(true);
    try {
      const data = await preparePdfAPI({
        file_name: activeFile,
        abrechnungsmonat,
        mode: "prepare",
      });
      toast.success(`Datei vorbereitet: ${data.imported_chunks} Abschnitte gefunden`);
      router.push("/abrechnungen/neu/process");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Fehler beim Vorbereiten");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Card className="mx-auto max-w-xl">
      <CardHeader>
        <CardTitle>Neue Abrechnung</CardTitle>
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

        <PdfUploader abrechnungsmonat={abrechnungsmonat} onUploaded={setActiveFile} />

        {activeFile && (
          <div className="flex items-center gap-2 text-sm text-primary">
            <CheckCircle2 className="h-4 w-4" />
            Datei: <span className="font-medium">{activeFile}</span>
          </div>
        )}

        <Button disabled={!canContinue || submitting} onClick={handleWeiter} className="w-full">
          Weiter →
        </Button>
      </CardContent>
    </Card>
  );
}
