"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "@/lib/toast";
import { CheckCircle2 } from "lucide-react";
import { useNewAbrechnung } from "../new-abrechnung-context";
import { preparePdfAPI } from "@/lib/api";
import { isValidBillingMonth } from "@/lib/utils";
import { Card, CardContent } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { PdfUploader } from "@/components/pdf-uploader";

export default function NewAbrechnungUploadPage() {
  const router = useRouter();
  const { activeFile, setActiveFile, abrechnungsmonat, setAbrechnungsmonat } = useNewAbrechnung();
  const [submitting, setSubmitting] = useState(false);

  const monthOk = isValidBillingMonth(abrechnungsmonat);
  const canContinue = Boolean(activeFile) && monthOk;

  const handleWeiter = async () => {
    if (!canContinue || !activeFile) return;
    setSubmitting(true);
    try {
      const data = await preparePdfAPI({
        file_name: activeFile,
        abrechnungsmonat,
      });
      toast.success(`Datei vorbereitet: ${data.imported_chunks} ${data.imported_chunks === 1 ? "Abschnitt" : "Abschnitte"} gefunden.`);
      const params = new URLSearchParams({
        file: activeFile,
        month: abrechnungsmonat,
      });
      router.push(`/abrechnungen/neu/process?${params.toString()}`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Die Datei konnte nicht vorbereitet werden. Bitte versuchen Sie es erneut.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-8">
      <PageHeader
        title="Neue Abrechnung"
        description="Schritt 1 von 2: Abrechnungsmonat wählen und Abrechnungsdatei hochladen."
        back={{ href: "/abrechnungen", label: "Zurück zum Import" }}
      />
      <Card>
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
              <p className="text-label text-danger-foreground">Format: MMJJJJ (z. B. 092025)</p>
            )}
          </div>

          <PdfUploader abrechnungsmonat={abrechnungsmonat} onUploaded={setActiveFile} />

          {activeFile && (
            <div className="flex items-center gap-2 text-table text-primary">
              <CheckCircle2 className="size-4" strokeWidth={1.75} aria-hidden="true" />
              Datei: <span className="font-medium">{activeFile}</span>
            </div>
          )}

          <Button disabled={!canContinue || submitting} onClick={handleWeiter} className="w-full">
            Datei vorbereiten
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
