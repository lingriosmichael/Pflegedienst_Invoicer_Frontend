"use client";

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Circle, CircleCheck, CircleX, FileText, Info, Loader2, RotateCcw } from "lucide-react";

import {
  getImportFailuresAPI,
  preparePdfAPI,
  processPdfAPI,
  retryFailedImportAPI,
  uploadPdfAPI,
  type DashboardSummary,
  type ImportMode,
  type UploadResult,
} from "@/lib/api";
import { billingMonthLabel } from "@/lib/billing-month";
import {
  accountRows,
  currentFileFromSummary,
  fileProblem,
  formatFileSize,
  importErrorText,
  queueRuns,
  type AccountRow,
  type AccountRun,
  type AccountRuns,
  type CurrentFile,
} from "@/lib/import-step";
import { toast } from "@/lib/toast";
import { cn } from "@/lib/utils";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ImportFailureList } from "@/components/import-failure-list";
import { PdfDropZone } from "@/components/pdf-uploader";

type Phase = "idle" | "uploading" | "preparing";

const ROW_ICONS = {
  neutral: { icon: Circle, className: "text-text-disabled" },
  running: { icon: Loader2, className: "animate-spin text-primary motion-reduce:animate-none" },
  success: { icon: CircleCheck, className: "text-green" },
  danger: { icon: CircleX, className: "text-red" },
} as const;

function plural(count: number, one: string, other: string) {
  return `${count} ${count === 1 ? one : other}`;
}

/**
 * Step 1 "Import" (spec Feature 1, step 1): upload the Abrechnungsdatei (the
 * backend also registers it as RZH evidence), then "Alle importieren" runs the
 * four Pflegekonten one after the other. Results and failures stay inline and
 * come back after a reload from GET /dashboard/summary and
 * GET /imports/{id}/failures.
 *
 * `onActionDone(wasDone)` tells the page an action finished, so it can refresh
 * the summary and move on when this step just became "Erledigt" (BR-3).
 */
export function ImportStep({
  month,
  summary,
  onRefresh,
  onActionDone,
  onBusyChange,
}: {
  month: string;
  summary: DashboardSummary | undefined;
  onRefresh: () => Promise<unknown>;
  onActionDone: () => void;
  onBusyChange: (busy: boolean) => void;
}) {
  const queryClient = useQueryClient();
  const monthLabel = billingMonthLabel(month);

  const [replacing, setReplacing] = useState(false);
  const [chosen, setChosen] = useState<File | null>(null);
  const [uploaded, setUploaded] = useState<UploadResult | null>(null);
  const [phase, setPhase] = useState<Phase>("idle");
  const [fileError, setFileError] = useState<string | null>(null);
  const [prepared, setPrepared] = useState<CurrentFile | null>(null);
  const [runs, setRuns] = useState<AccountRuns>({});
  const [retried, setRetried] = useState<Set<ImportMode>>(new Set());
  const [running, setRunning] = useState(false);
  const [announcement, setAnnouncement] = useState("");
  /** The same file again: the backend returns the same import, so nothing new happens (review PR 8, N4). */
  const [sameFile, setSameFile] = useState(false);

  const fromSummary = currentFileFromSummary(summary);
  // The file prepared on this visit wins until the summary knows it too.
  const current = prepared ?? fromSummary;
  const rows = accountRows(summary, current?.importId ?? null, runs);
  const pending = rows.filter((row) => row.pending);
  const busy = running || phase !== "idle";
  const showDropZone = !current || replacing;

  const setRun = (mode: ImportMode, run: AccountRun | null) =>
    setRuns((previous) => {
      const next = { ...previous };
      if (run) next[mode] = run;
      else delete next[mode];
      return next;
    });

  // ---------- upload and prepare ----------

  const prepare = async (file: File, upload: UploadResult) => {
    setPhase("preparing");
    setSameFile(false);
    const previousImportId = current?.importId ?? null;
    try {
      const result = await preparePdfAPI({
        file_name: upload.filename,
        abrechnungsmonat: month,
        display_name: upload.display_name ?? file.name,
      });
      setPrepared({
        importId: result.import_id,
        fileName: upload.filename,
        displayName: result.display_name ?? upload.display_name ?? file.name,
        size: upload.size ?? file.size,
      });
      setReplacing(false);
      setChosen(null);
      setUploaded(null);
      setFileError(null);
      setRuns({});
      setRetried(new Set());
      if (previousImportId && result.import_id === previousImportId) setSameFile(true);
      else toast.success("Abrechnungsdatei hochgeladen.");
      await onRefresh();
    } catch (error) {
      // The uploaded file is kept: "Erneut versuchen" only prepares again.
      setFileError(importErrorText(error, "prepare"));
    } finally {
      setPhase("idle");
    }
  };

  const upload = async (file: File) => {
    const problem = fileProblem(file);
    if (problem) {
      setChosen(null);
      setUploaded(null);
      setFileError(problem);
      return;
    }
    setChosen(file);
    setUploaded(null);
    setFileError(null);
    setPhase("uploading");
    let result: UploadResult;
    try {
      result = await uploadPdfAPI(file, month);
      setUploaded(result);
    } catch (error) {
      setFileError(importErrorText(error, "upload"));
      setPhase("idle");
      return;
    }
    await prepare(file, result);
  };

  /** Upload and prepare: the month select is locked meanwhile. */
  const track = async (work: () => Promise<void>) => {
    onBusyChange(true);
    try {
      await work();
    } finally {
      onBusyChange(false);
    }
  };

  const chooseFile = (file: File) => void track(() => upload(file));

  const retryFile = () => {
    if (!chosen) return;
    if (uploaded) void track(() => prepare(chosen, uploaded));
    else void track(() => upload(chosen));
  };

  // ---------- import runs ----------

  const runAccounts = async (modes: ImportMode[]) => {
    if (!current || modes.length === 0) return;
    onBusyChange(true);
    setRunning(true);
    setRuns((previous) => queueRuns(previous, modes));
    let failedCalls = 0;
    for (const mode of modes) {
      setRun(mode, { status: "running" });
      try {
        await processPdfAPI({ file_name: current.fileName, abrechnungsmonat: month, mode, import_id: current.importId });
        // Counts come from the summary: refresh before the row leaves "Wird importiert …".
        await onRefresh();
        void queryClient.invalidateQueries({ queryKey: ["import-failures", current.importId, mode] });
        setRun(mode, null);
        setAnnouncement(`${rows.find((row) => row.mode === mode)?.label ?? mode} importiert.`);
      } catch (error) {
        failedCalls += 1;
        // One account failing does not stop the others (spec step 1).
        setRun(mode, { status: "error", message: importErrorText(error, "process") });
      }
    }
    setRunning(false);
    onBusyChange(false);
    if (failedCalls === 0) toast.success(`${plural(modes.length, "Pflegekonto", "Pflegekonten")} importiert.`);
    onActionDone();
  };

  const retryFailed = async (row: AccountRow) => {
    if (!row.importId) return;
    onBusyChange(true);
    setRunning(true);
    setRun(row.mode, { status: "running" });
    try {
      await retryFailedImportAPI(row.importId, row.mode);
      await onRefresh();
      await queryClient.invalidateQueries({ queryKey: ["import-failures", row.importId, row.mode] });
      setRetried((previous) => new Set(previous).add(row.mode));
      setRun(row.mode, null);
    } catch (error) {
      setRun(row.mode, { status: "error", message: importErrorText(error, "process") });
    }
    setRunning(false);
    onBusyChange(false);
    onActionDone();
  };

  // ---------- render ----------

  const fileErrorId = "import-datei-fehler";
  const busyText = phase === "uploading" ? "Datei wird hochgeladen …" : phase === "preparing" ? "Datei wird vorbereitet …" : null;

  return (
    <div className="flex flex-col gap-4">
      {showDropZone ? (
        <div className="flex flex-col gap-3">
          <PdfDropZone
            title={`Abrechnungsdatei für ${monthLabel} hochladen`}
            busyText={busyText}
            onFile={chooseFile}
            errorId={fileError ? fileErrorId : undefined}
          />
          {fileError && (
            <Alert variant="destructive" id={fileErrorId} role="alert">
              <CircleX aria-hidden="true" />
              <AlertTitle>
                {chosen ? `${chosen.name} konnte nicht übernommen werden.` : "Diese Datei kann nicht verwendet werden."}
              </AlertTitle>
              <AlertDescription>
                <p>{fileError}</p>
                {chosen && (
                  <Button variant="outline" size="sm" className="mt-2 text-text-primary" onClick={retryFile} disabled={busy}>
                    <RotateCcw aria-hidden="true" />
                    Erneut versuchen
                  </Button>
                )}
              </AlertDescription>
            </Alert>
          )}
          {replacing && current && (
            <Button
              variant="link"
              size="sm"
              className="h-auto w-fit px-0"
              disabled={busy}
              onClick={() => {
                setReplacing(false);
                setChosen(null);
                setUploaded(null);
                setFileError(null);
              }}
            >
              Bei {current.displayName} bleiben
            </Button>
          )}
        </div>
      ) : (
        current && (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-border-default bg-surface-subtle px-4 py-3">
            <FileText className="size-4 shrink-0 text-text-secondary" strokeWidth={1.75} aria-hidden="true" />
            <p className="min-w-0 flex-1 truncate text-table">
              <span className="font-medium text-text-primary">{current.displayName}</span>
              {current.size !== null && <span className="text-text-secondary"> · {formatFileSize(current.size)}</span>}
            </p>
            <Button
              variant="link"
              size="sm"
              className="h-auto px-0"
              disabled={busy}
              onClick={() => {
                setReplacing(true);
                setFileError(null);
                setSameFile(false);
              }}
            >
              Andere Datei verwenden
            </Button>
          </div>
        )
      )}

      {current && !replacing && sameFile && (
        <Alert role="status">
          <Info aria-hidden="true" />
          <AlertDescription>
            {pending.length === 0
              ? `Diese Datei ist für ${monthLabel} bereits importiert. Es wurde nichts doppelt angelegt.`
              : `Diese Datei ist für ${monthLabel} bereits hochgeladen. Importieren Sie die übrigen Pflegekonten.`}
          </AlertDescription>
        </Alert>
      )}

      {current && !replacing && (
        <>
          <ul className="divide-y divide-border-subtle rounded-lg border border-border-default" aria-label="Pflegekonten">
            {rows.map((row) => (
              <AccountRowItem
                key={row.mode}
                row={row}
                retried={retried.has(row.mode)}
                busy={busy}
                onRetryFailed={() => retryFailed(row)}
                onRetryRun={() => runAccounts([row.mode])}
              />
            ))}
          </ul>
          <p className="sr-only" aria-live="polite">
            {announcement}
          </p>
          {pending.length > 0 && (
            <div className="flex flex-wrap items-center gap-3">
              <Button onClick={() => runAccounts(pending.map((row) => row.mode))} disabled={busy} aria-busy={running}>
                {running && <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden="true" />}
                {running ? "Wird importiert …" : pending.length === rows.length ? "Alle importieren" : "Übrige importieren"}
              </Button>
              {!running && pending.length < rows.length && (
                <p className="text-label text-text-secondary">
                  {plural(pending.length, "Pflegekonto ist", "Pflegekonten sind")} noch nicht importiert.
                </p>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}

function AccountRowItem({
  row,
  retried,
  busy,
  onRetryFailed,
  onRetryRun,
}: {
  row: AccountRow;
  retried: boolean;
  busy: boolean;
  onRetryFailed: () => void;
  onRetryRun: () => void;
}) {
  const { icon: Icon, className } = ROW_ICONS[row.tone];
  return (
    <li className="flex flex-col gap-3 px-4 py-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <Icon className={cn("size-4 shrink-0", className)} strokeWidth={2} aria-hidden="true" />
        <span className="min-w-0 flex-1 text-table font-medium text-text-primary">{row.label}</span>
        <span className="text-table text-text-secondary tabular-nums">
          {row.parts.map((part, i) => (
            <span key={i} className={cn(part.tone === "danger" && "font-medium text-danger-foreground")}>
              {i > 0 && " · "}
              {part.text}
            </span>
          ))}
        </span>
      </div>
      {row.error && (
        <div className="flex flex-col gap-2 pl-7">
          <p className="text-label text-danger-foreground" role="alert">
            {row.error}
          </p>
          <Button variant="outline" size="sm" className="w-fit" onClick={onRetryRun} disabled={busy}>
            <RotateCcw aria-hidden="true" />
            Erneut versuchen
          </Button>
        </div>
      )}
      {!row.error && row.failedOpen > 0 && row.importId && (
        <AccountFailures row={row} importId={row.importId} retried={retried} busy={busy} onRetry={onRetryFailed} />
      )}
    </li>
  );
}

function AccountFailures({
  row,
  importId,
  retried,
  busy,
  onRetry,
}: {
  row: AccountRow;
  importId: string;
  retried: boolean;
  busy: boolean;
  onRetry: () => void;
}) {
  const failures = useQuery({
    queryKey: ["import-failures", importId, row.mode, row.failedOpen],
    queryFn: () => getImportFailuresAPI(importId, row.mode),
    // Patient names are read from the PDF on request: don't keep them around.
    staleTime: 0,
    gcTime: 0,
  });

  return (
    <div className="flex flex-col gap-2 pl-7">
      {failures.isPending ? (
        <div className="flex flex-col gap-2" aria-hidden="true">
          {Array.from({ length: Math.min(row.failedOpen, 3) }).map((_, i) => (
            <Skeleton key={i} className="h-20 w-full rounded-lg" />
          ))}
        </div>
      ) : failures.isError ? (
        <p className="text-label text-danger-foreground">
          {importErrorText(failures.error, "failures")}{" "}
          <Button variant="link" size="sm" className="h-auto px-0" onClick={() => failures.refetch()}>
            Erneut laden
          </Button>
        </p>
      ) : (
        <ImportFailureList failures={failures.data.failures} />
      )}
      {retried && (
        <p className="text-label text-text-secondary">
          Wenn ein Eintrag weiterhin nicht übernommen wird, wenden Sie sich an die Systembetreuung.
        </p>
      )}
      <Button variant="outline" size="sm" className="w-fit" onClick={onRetry} disabled={busy}>
        <RotateCcw aria-hidden="true" />
        Erneut versuchen
        <span className="sr-only">: {row.label}</span>
      </Button>
    </div>
  );
}
