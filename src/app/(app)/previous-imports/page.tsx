"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { History, RefreshCw } from "lucide-react";
import { listPreviousImportsAPI } from "@/lib/api";
import { closingHref } from "@/lib/billing-month";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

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

export default function PreviousImportsPage() {
  const { data, isLoading, error, refetch, isFetching } = useQuery({
    queryKey: ["previous-imports"],
    queryFn: () => listPreviousImportsAPI().then((d) => d.files || []),
  });

  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        title="Importierte Dateien"
        // History only (Michael, 17 Dec 2026: one place to upload, step 1 of "Monat abschließen").
        description={
          <>
            Neue Dateien laden Sie unter{" "}
            <Link href={closingHref(null, "import")} className="font-medium text-primary underline-offset-4 hover:underline">
              Monat abschließen
            </Link>{" "}
            hoch.
          </>
        }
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
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>

    </div>
  );
}
