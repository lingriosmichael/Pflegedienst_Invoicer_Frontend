"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { History } from "lucide-react";
import { listPreviousImportsAPI } from "@/lib/api";
import { closingHref } from "@/lib/billing-month";
import { storedFileDisplayName } from "@/lib/rzh-cases";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import { buttonVariants } from "@/components/ui/button";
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
  const { data, isLoading, error } = useQuery({
    queryKey: ["previous-imports"],
    queryFn: () => listPreviousImportsAPI().then((d) => d.files || []),
  });

  return (
    <div className="flex flex-col gap-8">
      {/* History only (Michael, 17 Dec 2026: one place to upload, step 1 of "Monat
          abschließen"; the empty state links there). I1: no manual refresh. */}
      <PageHeader title="Importierte Dateien" />

    <Card className="gap-0 py-0">
      <CardContent className="has-[>[role=status]]:py-5 has-[>[data-slot=alert]]:py-5 has-[>[data-slot=empty-state]]:py-5">
        {error && (
          <Alert variant="destructive" className="mb-4">
            <AlertDescription>Die importierten Dateien konnten nicht geladen werden. Bitte laden Sie die Seite neu.</AlertDescription>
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
            action={
              <Link href={closingHref(null, "import")} className={buttonVariants({ variant: "outline" })}>
                Monat abschließen
              </Link>
            }
          />
        ) : (
          <Table flush containerClassName="border-y-0">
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
                  {/* I1: the name as uploaded, without the internal upload id (as on RZH-Abgleich). */}
                  <TableCell className="max-w-96 truncate font-medium text-text-primary" title={storedFileDisplayName(file.filename)}>
                    {storedFileDisplayName(file.filename)}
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
