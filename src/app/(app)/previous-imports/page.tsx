"use client";

import { useState } from "react";
import Link from "next/link";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { History, Loader2, RefreshCw, CloudUpload } from "lucide-react";
import { toast } from "@/lib/toast";
import { messageOf } from "@/lib/error-text";
import { listPreviousImportsAPI, reimportPdfAPI, ImportedFile } from "@/lib/api";
import { billingMonthLabel, billingMonthOptions, closingHref } from "@/lib/billing-month";
import { plural } from "@/lib/month-issue";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ImportFailureList } from "@/components/import-failure-list";

// Labels: glossary-de.md §4 ("SGB\u00a0XI" with a non-breaking space; never "Entleistung").
const IMPORT_MODES = [
  { value: "sgbxi", label: "SGB\u00a0XI" },
  { value: "sgbv", label: "SGB\u00a0V (Pflegekonto 4092)" },
  { value: "verhinderungspflege", label: "Verhinderungspflege (Pflegekonto 4050)" },
  { value: "entleistung", label: "Entlastungsleistung (Pflegekonto 4064)" },
];
// Base UI shows the raw value ("sgbxi") in the trigger unless the Select knows the labels.
const IMPORT_MODE_ITEMS: Record<string, string> = Object.fromEntries(IMPORT_MODES.map((m) => [m.value, m.label]));

function formatFileSize(bytes: number) {
  const size = (value: number) => value.toLocaleString("de-DE", { maximumFractionDigits: 1 });
  if (bytes < 1024) return `${bytes}\u00a0B`;
  if (bytes < 1024 * 1024) return `${size(bytes / 1024)}\u00a0KB`;
  return `${size(bytes / (1024 * 1024))}\u00a0MB`;
}

function formatDate(modified: number) {
  const date = new Date(modified * 1000);
  const day = date.toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric" });
  const time = date.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });
  return `${day}, ${time}\u00a0Uhr`;
}

const monthOptions = billingMonthOptions();
const monthItems = Object.fromEntries(monthOptions.map((m) => [m, billingMonthLabel(m)]));

export default function PreviousImportsPage() {
  const queryClient = useQueryClient();
  const [selectedFile, setSelectedFile] = useState<ImportedFile | null>(null);
  // A month select, never a typed MMJJJJ code (audit X2, glossary §7). It starts empty: duplicates are only
  // recognised within the same month, so a preselected wrong month would copy every entry (review fe12 B1).
  const [abrechnungsmonat, setAbrechnungsmonat] = useState<string | null>(null);
  const [importMode, setImportMode] = useState("sgbxi");

  const { data, isLoading, error, refetch, isFetching } = useQuery({
    queryKey: ["previous-imports"],
    queryFn: () => listPreviousImportsAPI().then((d) => d.files || []),
  });

  const reimport = useMutation({
    mutationFn: () =>
      reimportPdfAPI({
        filename: selectedFile!.filename,
        abrechnungsmonat: abrechnungsmonat!,
        import_mode: importMode,
      }),
    onSuccess: (result) => {
      queryClient.invalidateQueries({ queryKey: ["previous-imports"] });
      // A clean run is a confirmation (toast); failures stay in the dialog with their reasons (X4).
      if (!result.failed) {
        toast.success(`${plural(result.committed, "Eintrag", "Einträge")} übernommen.`);
        closeDialog();
      }
    },
  });

  const closeDialog = () => {
    setSelectedFile(null);
    setAbrechnungsmonat(null);
    setImportMode("sgbxi");
    reimport.reset();
  };

  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        title="Importierte Dateien"
        description="Bereits hochgeladene Abrechnungsdateien erneut importieren. Bereits übernommene Einträge werden nur im selben Abrechnungsmonat erkannt und dort nicht doppelt angelegt."
        actions={
          <Button variant="outline" onClick={() => refetch()} disabled={isFetching}>
            <RefreshCw
              className={isFetching ? "animate-spin motion-reduce:animate-none" : undefined}
              strokeWidth={1.75}
              aria-hidden="true"
            />
            Aktualisieren
          </Button>
        }
      />

    <Card>
      <CardContent>
        {error && (
          <Alert variant="destructive" className="mb-4">
            <AlertDescription>Die importierten Dateien konnten nicht geladen werden. Bitte versuchen Sie es mit „Aktualisieren“ erneut.</AlertDescription>
          </Alert>
        )}

        {isLoading ? (
          <div className="flex flex-col gap-2" role="status" aria-label="Dateien werden geladen">
            {Array.from({ length: 5 }).map((_, i) => (
              <Skeleton key={i} className="h-10 w-full" />
            ))}
          </div>
        ) : data && data.length === 0 ? (
          <EmptyState
            variant="inline"
            icon={History}
            title="Noch keine Abrechnungsdateien importiert."
            description={
              <>
                Neue Dateien laden Sie unter{" "}
                <Link href={closingHref(null, "import")} className="font-medium text-primary underline-offset-4 hover:underline">
                  Monat abschließen
                </Link>{" "}
                hoch.
              </>
            }
          />
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Dateiname</TableHead>
                <TableHead className="text-right">Größe</TableHead>
                <TableHead className="text-right">Zuletzt geändert</TableHead>
                <TableHead className="text-right">Aktionen</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data?.map((file) => (
                <TableRow key={file.filename}>
                  <TableCell className="max-w-96 truncate font-medium text-text-primary" title={file.filename}>
                    {file.filename}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{formatFileSize(file.size)}</TableCell>
                  <TableCell className="text-right tabular-nums">{formatDate(file.modified)}</TableCell>
                  <TableCell className="text-right">
                    <Button size="sm" variant="outline" onClick={() => setSelectedFile(file)}>
                      <CloudUpload strokeWidth={1.75} aria-hidden="true" />
                      Erneut importieren
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>

      <Dialog open={!!selectedFile} onOpenChange={(open) => !open && closeDialog()}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="break-all">Datei erneut importieren: {selectedFile?.filename}</DialogTitle>
          </DialogHeader>

          <div className="flex flex-col gap-4">
            {reimport.error && (
              <Alert variant="destructive" role="alert">
                <AlertDescription>
                  {messageOf(reimport.error, "Die Datei konnte nicht erneut importiert werden.")}
                </AlertDescription>
              </Alert>
            )}

            {reimport.data && reimport.data.failed > 0 && (
              <div className="rounded-lg border border-border-default p-3 text-table" aria-live="polite">
                <p className="text-danger-foreground">
                  {plural(reimport.data.committed, "Eintrag", "Einträge")} übernommen, {reimport.data.failed} nicht übernommen.
                </p>
                <ImportFailureList failures={reimport.data.failures} />
              </div>
            )}

            <div className="flex flex-col gap-2">
              <Label id="reimport-month-label">Abrechnungsmonat</Label>
              <Select
                items={monthItems}
                value={abrechnungsmonat}
                onValueChange={(value) => value && setAbrechnungsmonat(value)}
              >
                <SelectTrigger aria-labelledby="reimport-month-label" className="w-full tabular-nums">
                  <SelectValue placeholder="Monat wählen" />
                </SelectTrigger>
                <SelectContent alignItemWithTrigger={false} className="max-h-72">
                  {monthOptions.map((m) => (
                    <SelectItem key={m} value={m}>
                      {monthItems[m]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-label text-text-secondary">
                Der Monat, für den die Datei abgerechnet wurde. In einem anderen Monat werden alle Einträge neu
                angelegt.
              </p>
            </div>

            <div className="flex flex-col gap-2">
              <Label id="reimport-mode-label">Pflegekonto</Label>
              <Select items={IMPORT_MODE_ITEMS} value={importMode} onValueChange={(value) => value && setImportMode(value)}>
                <SelectTrigger aria-labelledby="reimport-mode-label" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {IMPORT_MODES.map((m) => (
                    <SelectItem key={m.value} value={m.value}>
                      {m.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={closeDialog} disabled={reimport.isPending}>
              Abbrechen
            </Button>
            <Button
              onClick={() => reimport.mutate()}
              disabled={reimport.isPending || !abrechnungsmonat}
            >
              {reimport.isPending && <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden="true" />}
              Erneut importieren
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
