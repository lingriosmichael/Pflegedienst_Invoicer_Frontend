"use client";

import { useCallback, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { CircleAlert, FileArchive, Info, Loader2, Printer, TriangleAlert, X } from "lucide-react";

import {
  checkInvoiceFilesAPI,
  downloadInvoiceFilesAPI,
  InvoiceFilesError,
  type InvoiceFileKind,
  type InvoiceFileSkip,
  type InvoiceFilesCheck,
  type InvoiceFilesProgress,
  type InvoiceFilesSource,
} from "@/lib/api";
import {
  checkCounts,
  checkDescription,
  checkQuestion,
  downloadMessage,
  FILE_KIND_WORDS,
  groupNumbers,
  groupSkipped,
  missingAfterDownload,
  progressLabel,
} from "@/lib/invoice-files";
import { plural } from "@/lib/invoice-list";
import { toast } from "@/lib/toast";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";

/** Where the request came from: the bulk bar (selection) or the page buttons (every filtered row). */
export type FilesOrigin = "selection" | "filter";

export interface FilesRequest {
  kind: InvoiceFileKind;
  origin: FilesOrigin;
  source: InvoiceFilesSource;
  /** "Auswahl: 12 Rechnungen" / "Alle gefilterten Rechnungen · November 2026". */
  scope: string;
}

interface FilesJob {
  origin: FilesOrigin;
  progress: InvoiceFilesProgress;
}

export interface FilesOutcome {
  kind: InvoiceFileKind;
  tone: "warning" | "error";
  title: string;
  description?: string;
  /** Invoices that are not in the file, with the German reason. */
  missing: InvoiceFileSkip[];
  /** Missing, but which ones can't be told (a PDF that broke while building). */
  unexplained: number;
  /** Nothing was saved: offer to try again. */
  retry?: FilesRequest;
}

const ICONS = { zip: FileArchive, pdf: Printer } as const;

/**
 * ZIP and Sammeldruck jobs of the page. Both kinds can run at once; each kind once. The page stays
 * usable while they run (filters, paging, other actions); the progress is in the button.
 */
export function useInvoiceFiles() {
  const [request, setRequest] = useState<FilesRequest | null>(null);
  const [jobs, setJobs] = useState<Partial<Record<InvoiceFileKind, FilesJob>>>({});
  const [outcome, setOutcome] = useState<FilesOutcome | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const running = useRef<Partial<Record<InvoiceFileKind, boolean>>>({});

  const open = useCallback((next: FilesRequest) => {
    if (running.current[next.kind]) return;
    setRequest(next);
  }, []);

  const run = useCallback(async (job: FilesRequest, check: InvoiceFilesCheck) => {
    const { kind, origin, source } = job;
    if (running.current[kind]) return;
    running.current[kind] = true;
    setOutcome((current) => (current?.kind === kind ? null : current));
    setAnnouncement(FILE_KIND_WORDS[kind].building);
    const setProgress = (progress: InvoiceFilesProgress) =>
      setJobs((current) => ({ ...current, [kind]: { origin, progress } }));
    try {
      const result = await downloadInvoiceFilesAPI(kind, source, setProgress);
      const received = result.included ?? check.included_count;
      let missing: ReturnType<typeof missingAfterDownload> = { named: [], unexplained: 0 };
      if (received < check.included_count) {
        // Fewer than promised (a file went missing meanwhile): a second check names them.
        const recheck = await checkInvoiceFilesAPI(source).catch(() => null);
        missing = missingAfterDownload(check.included, received, recheck);
      }
      const missingCount = missing.named.length + missing.unexplained;
      const message = downloadMessage(kind, received, missingCount);
      setAnnouncement(message);
      if (missingCount === 0) {
        toast.success(message, { description: result.fileName });
      } else {
        setOutcome({
          kind,
          tone: "warning",
          title: message,
          description: `Datei: ${result.fileName}`,
          missing: missing.named,
          unexplained: missing.unexplained,
        });
      }
    } catch (error) {
      const title =
        error instanceof Error && error.message
          ? error.message
          : `${FILE_KIND_WORDS[kind].file} konnte nicht erstellt werden.`;
      const skipped = error instanceof InvoiceFilesError ? error.skipped : [];
      setAnnouncement(title);
      setOutcome({
        kind,
        tone: "error",
        title,
        description:
          skipped.length > 0
            ? "Es wurde keine Datei gespeichert. Diese Rechnungen haben kein PDF:"
            : "Es wurde keine Datei gespeichert. Bitte versuchen Sie es erneut. Wenn es wieder passiert, wenden Sie sich an die Systembetreuung.",
        missing: skipped,
        unexplained: 0,
        retry: skipped.length > 0 ? undefined : job,
      });
    } finally {
      running.current[kind] = false;
      setJobs((current) => {
        const next = { ...current };
        delete next[kind];
        return next;
      });
    }
  }, []);

  return {
    request,
    jobs,
    outcome,
    announcement,
    open,
    close: () => setRequest(null),
    confirm: (job: FilesRequest, check: InvoiceFilesCheck) => {
      setRequest(null);
      void run(job, check);
    },
    dismissOutcome: () => setOutcome(null),
    retry: (job: FilesRequest) => {
      setOutcome(null);
      open(job);
    },
  };
}

/** "PDFs herunterladen (ZIP)" / "Sammeldruck (PDF)": the running job's progress replaces the label. */
export function FilesButton({
  kind,
  origin,
  job,
  disabled,
  size,
  onClick,
}: {
  kind: InvoiceFileKind;
  origin: FilesOrigin;
  job: FilesJob | undefined;
  disabled?: boolean;
  size?: "sm" | "default";
  onClick: () => void;
}) {
  const Icon = ICONS[kind];
  const mine = job?.origin === origin;
  return (
    <Button
      variant="outline"
      size={size}
      onClick={onClick}
      // A running kind blocks both of its buttons; the other kind and the rest of the page stay usable.
      disabled={disabled || !!job}
      aria-busy={mine || undefined}
      className="tabular-nums"
    >
      {mine ? (
        <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden="true" />
      ) : (
        <Icon strokeWidth={1.75} aria-hidden="true" />
      )}
      {mine ? progressLabel(kind, job.progress) : FILE_KIND_WORDS[kind].button}
    </Button>
  );
}

/** What the list's skipped or missing rows look like: grouped by reason, numbers named. */
function SkipList({ skipped, className }: { skipped: InvoiceFileSkip[]; className?: string }) {
  return (
    <ul className={className}>
      {groupSkipped(skipped).map((group) => (
        <li key={`${group.reason}:${group.message}`} className="flex flex-col">
          <span>{group.message}</span>
          <span className="text-label tabular-nums opacity-90">{groupNumbers(group)}</span>
        </li>
      ))}
    </ul>
  );
}

/**
 * Before downloading: how many invoices the file holds and which are skipped, with the German
 * reason (`POST /invoices/files/check`). Confirming closes the dialog and starts the download.
 */
export function InvoiceFilesDialog({
  request,
  onOpenChange,
  onConfirm,
}: {
  request: FilesRequest | null;
  onOpenChange: (open: boolean) => void;
  onConfirm: (request: FilesRequest, check: InvoiceFilesCheck) => void;
}) {
  return (
    <Dialog open={!!request} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        {request && (
          <FilesCheck
            key={`${request.kind}:${JSON.stringify(request.source)}`}
            request={request}
            onClose={() => onOpenChange(false)}
            onConfirm={onConfirm}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function FilesCheck({
  request,
  onClose,
  onConfirm,
}: {
  request: FilesRequest;
  onClose: () => void;
  onConfirm: (request: FilesRequest, check: InvoiceFilesCheck) => void;
}) {
  const { kind, source, scope } = request;
  const words = FILE_KIND_WORDS[kind];
  const check = useQuery({
    queryKey: ["invoice-files-check", JSON.stringify(source)],
    queryFn: ({ signal }) => checkInvoiceFilesAPI(source, signal),
    staleTime: 0,
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
  });
  const data = check.data;

  return (
    <div className="flex flex-col gap-4">
      <DialogHeader>
        <DialogTitle className="pr-8">{data ? checkQuestion(kind, data) : words.button}</DialogTitle>
        <DialogDescription>{data ? checkDescription(kind, data) : scope}</DialogDescription>
      </DialogHeader>

      {check.isPending ? (
        <div className="flex flex-col gap-2" aria-busy="true">
          <p className="flex items-center gap-1.5 text-label text-text-secondary" role="status">
            <Loader2 className="size-3.5 animate-spin motion-reduce:animate-none" aria-hidden="true" />
            Rechnungen werden geprüft …
          </p>
          <Skeleton className="h-5 w-56" />
          <Skeleton className="h-12 w-full" />
        </div>
      ) : check.isError ? (
        <Alert variant="destructive" role="alert">
          <CircleAlert aria-hidden="true" />
          <AlertTitle>
            {check.error instanceof Error && check.error.message
              ? check.error.message
              : "Die Rechnungen konnten nicht geprüft werden."}
          </AlertTitle>
          <AlertDescription className="flex flex-col items-start gap-3">
            <span>Bitte versuchen Sie es erneut.</span>
            <Button variant="outline" size="sm" onClick={() => check.refetch()} disabled={check.isFetching}>
              {check.isFetching && <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden="true" />}
              Erneut prüfen
            </Button>
          </AlertDescription>
        </Alert>
      ) : data ? (
        <div className="flex flex-col gap-3">
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-label">
            <dt className="text-text-secondary">Umfang</dt>
            <dd className="text-text-primary">{scope}</dd>
            <dt className="text-text-secondary">Rechnungen</dt>
            <dd className="font-medium text-text-primary tabular-nums">{checkCounts(data)}</dd>
            {data.included_count > 0 && (
              <>
                <dt className="text-text-secondary">Datei</dt>
                <dd className="break-all text-text-primary">{kind === "zip" ? data.zip_file_name : data.pdf_file_name}</dd>
              </>
            )}
          </dl>
          {data.skipped_count > 0 && (
            <Alert variant={data.included_count > 0 ? "default" : "warning"}>
              <Info strokeWidth={1.75} aria-hidden="true" />
              <AlertTitle>
                {data.included_count > 0
                  ? `${plural(data.skipped_count, "Rechnung wird", "Rechnungen werden")} übersprungen:`
                  : "Übersprungen:"}
              </AlertTitle>
              <AlertDescription>
                <SkipList skipped={data.skipped} className="mt-1 flex max-h-56 flex-col gap-2 overflow-y-auto pr-1" />
              </AlertDescription>
            </Alert>
          )}
        </div>
      ) : null}

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          {data && data.included_count === 0 ? "Schließen" : "Abbrechen"}
        </Button>
        {!(data && data.included_count === 0) && (
          <Button
            type="button"
            onClick={() => data && onConfirm(request, data)}
            disabled={!data || check.isFetching}
          >
            {kind === "zip" ? (
              <FileArchive strokeWidth={1.75} aria-hidden="true" />
            ) : (
              <Printer strokeWidth={1.75} aria-hidden="true" />
            )}
            {words.confirm}
          </Button>
        )}
      </DialogFooter>
    </div>
  );
}

/** Stays on the page after a download that misses invoices, or after a failure (spec: name them). */
export function FilesOutcomeAlert({
  outcome,
  onDismiss,
  onRetry,
}: {
  outcome: FilesOutcome;
  onDismiss: () => void;
  onRetry: (request: FilesRequest) => void;
}) {
  const error = outcome.tone === "error";
  return (
    <Alert variant={error ? "destructive" : "warning"} role={error ? "alert" : "status"} className="pr-12">
      {error ? <CircleAlert aria-hidden="true" /> : <TriangleAlert aria-hidden="true" />}
      <AlertTitle>{outcome.title}</AlertTitle>
      <AlertDescription className="flex flex-col items-start gap-2">
        {outcome.description && <span className="break-all">{outcome.description}</span>}
        {outcome.missing.length > 0 && (
          <SkipList skipped={outcome.missing} className="flex max-h-64 flex-col gap-1.5 overflow-y-auto" />
        )}
        {outcome.unexplained > 0 && (
          <span>
            {plural(outcome.unexplained, "PDF konnte", "PDFs konnten")} beim Erstellen nicht gelesen werden. Laden Sie die
            Rechnungen einzeln herunter, um zu sehen, welche fehlen.
          </span>
        )}
        {outcome.retry && (
          <Button variant="outline" size="sm" onClick={() => outcome.retry && onRetry(outcome.retry)}>
            Erneut versuchen
          </Button>
        )}
      </AlertDescription>
      <Button
        variant="ghost"
        size="icon-sm"
        className="absolute top-2 right-2"
        aria-label="Hinweis schließen"
        onClick={onDismiss}
      >
        <X strokeWidth={1.75} aria-hidden="true" />
      </Button>
    </Alert>
  );
}
