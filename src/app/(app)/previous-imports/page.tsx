"use client";

import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Loader2, RefreshCw, CloudUpload } from "lucide-react";
import { toast } from "sonner";
import { listPreviousImportsAPI, reimportPdfAPI, ImportedFile } from "@/lib/api";
import { isValidBillingMonth } from "@/lib/utils";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ImportFailureList } from "@/components/import-failure-list";

const IMPORT_MODES = [
  { value: "sgbxi", label: "SGBXI (Pflege)" },
  { value: "sgbv", label: "SGBV (Pflegekasse)" },
  { value: "verhinderungspflege", label: "Verhinderungspflege" },
  { value: "entleistung", label: "Entleistung" },
];

function formatFileSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(2)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatDate(modified: number) {
  return new Date(modified * 1000).toLocaleString();
}

export default function PreviousImportsPage() {
  const queryClient = useQueryClient();
  const [selectedFile, setSelectedFile] = useState<ImportedFile | null>(null);
  const [abrechnungsmonat, setAbrechnungsmonat] = useState("");
  const [importMode, setImportMode] = useState("sgbxi");

  const { data, isLoading, error, refetch, isFetching } = useQuery({
    queryKey: ["previous-imports"],
    queryFn: () => listPreviousImportsAPI().then((d) => d.files || []),
  });

  const reimport = useMutation({
    mutationFn: () =>
      reimportPdfAPI({
        filename: selectedFile!.filename,
        abrechnungsmonat,
        import_mode: importMode,
      }),
    onSuccess: (result) => {
      const filename = selectedFile?.filename ?? "Datei";
      if (result.failed > 0) {
        toast.warning(
          `${filename}: ${result.committed} verarbeitet, ${result.failed} fehlgeschlagen`
        );
      } else {
        toast.success(`${filename}: ${result.committed} Rechnungen verarbeitet`);
      }
      queryClient.invalidateQueries({ queryKey: ["previous-imports"] });
      if (!result.failed) closeDialog();
    },
    onError: (e) => {
      toast.error(e instanceof Error ? e.message : "Fehler beim Neuimport");
    },
  });

  const closeDialog = () => {
    setSelectedFile(null);
    setAbrechnungsmonat("");
    setImportMode("sgbxi");
    reimport.reset();
  };

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between">
        <CardTitle>Zuvor importierte Dateien</CardTitle>
        <Button variant="outline" onClick={() => refetch()} disabled={isFetching}>
          <RefreshCw className={`mr-2 h-4 w-4 ${isFetching ? "animate-spin" : ""}`} />
          Aktualisieren
        </Button>
      </CardHeader>
      <CardContent>
        {error && (
          <Alert variant="destructive" className="mb-4">
            <AlertDescription>Vorherige Importe konnten nicht geladen werden</AlertDescription>
          </Alert>
        )}

        {isLoading ? (
          <div className="flex justify-center py-8">
            <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
          </div>
        ) : data && data.length === 0 ? (
          <Alert>
            <AlertDescription>
              Keine zuvor importierten Dateien gefunden. Verwenden Sie &quot;Neue Abrechnung&quot;, um neue PDFs
              hochzuladen.
            </AlertDescription>
          </Alert>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Dateiname</TableHead>
                <TableHead>Größe</TableHead>
                <TableHead>Zuletzt geändert</TableHead>
                <TableHead className="text-right">Aktionen</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data?.map((file) => (
                <TableRow key={file.filename}>
                  <TableCell>{file.filename}</TableCell>
                  <TableCell>{formatFileSize(file.size)}</TableCell>
                  <TableCell>{formatDate(file.modified)}</TableCell>
                  <TableCell className="text-right">
                    <Button size="sm" onClick={() => setSelectedFile(file)}>
                      <CloudUpload className="mr-2 h-4 w-4" />
                      Erneut importieren
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </CardContent>

      <Dialog open={!!selectedFile} onOpenChange={(open) => !open && closeDialog()}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>PDF erneut importieren: {selectedFile?.filename}</DialogTitle>
          </DialogHeader>

          <div className="flex flex-col gap-4">
            {reimport.error && (
              <Alert variant="destructive">
                <AlertDescription>
                  {reimport.error instanceof Error ? reimport.error.message : "Fehler beim Neuimport"}
                </AlertDescription>
              </Alert>
            )}

            {reimport.data && reimport.data.failed > 0 && (
              <div className="rounded-md border p-3 text-sm">
                <p className="text-destructive">
                  {reimport.data.committed} verarbeitet, {reimport.data.failed} fehlgeschlagen
                </p>
                <ImportFailureList failures={reimport.data.failures} />
              </div>
            )}

            <div className="flex flex-col gap-2">
              <Label htmlFor="reimport-month">Abrechnungsmonat</Label>
              <Input
                id="reimport-month"
                placeholder="MMYYYY (z.B. 102025)"
                value={abrechnungsmonat}
                onChange={(e) => setAbrechnungsmonat(e.target.value.replace(/\s+/g, ""))}
              />
              {abrechnungsmonat.length > 0 && !isValidBillingMonth(abrechnungsmonat) && (
                <p className="text-xs text-destructive">Format: MMYYYY (z.B. 102025)</p>
              )}
            </div>

            <div className="flex flex-col gap-2">
              <Label>Importmodus</Label>
              <Select value={importMode} onValueChange={(value) => value && setImportMode(value)}>
                <SelectTrigger>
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
              disabled={!isValidBillingMonth(abrechnungsmonat) || reimport.isPending}
            >
              {reimport.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Erneut importieren
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
