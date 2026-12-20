"use client";

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Circle, CircleCheck, CircleX, FileText, Info, Loader2, Plus, RotateCcw } from "lucide-react";

import {
  getImportFailuresAPI,
  preparePdfAPI,
  processPdfAPI,
  retryFailedImportAPI,
  uploadPdfAPI,
  type DashboardSummary,
  type ImportFailure,
  type ImportMode,
  type UploadResult,
} from "@/lib/api";
import { billingMonthLabel } from "@/lib/billing-month";
import {
  ACCOUNT_LABELS,
  IMPORT_ORDER,
  accountRows,
  fileCountText,
  fileProblem,
  filesLine,
  importErrorText,
  pendingRuns,
  queueRuns,
  retryAction,
  runsForFile,
  type AccountRow,
  type AccountRun,
  type AccountRuns,
  type FailureFile,
  type PendingRun,
} from "@/lib/import-step";
import { monthFiles, samePeriodConflictCount, type MonthFile } from "@/lib/month-files";
import { toast } from "@/lib/toast";
import { cn } from "@/lib/utils";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { DecisionCardSkeleton } from "@/components/ui/decision-card";
import { ImportFailureList } from "@/components/import-failure-list";
import { PdfDropZone } from "@/components/pdf-uploader";
import { SamePeriodConflicts } from "@/components/monatsabschluss/same-period-conflicts";
import { CloseFailureDialog } from "@/components/monatsabschluss/close-failure-dialog";
import { VerordnungGaps } from "@/components/monatsabschluss/verordnung-gaps";
import { verordnungGapCount } from "@/lib/verordnungen";

type Phase = "idle" | "uploading" | "preparing";
type Notice = "same" | "added" | null;

/** A file prepared on this visit, shown until the summary lists it. */
type PreparedFile = Pick<MonthFile, "importId" | "fileName" | "displayName">;

const ROW_ICONS = {
  neutral: { icon: Circle, className: "text-text-disabled" },
  running: { icon: Loader2, className: "animate-spin text-primary motion-reduce:animate-none" },
  success: { icon: CircleCheck, className: "text-green" },
  danger: { icon: CircleX, className: "text-red" },
} as const;

function plural(count: number, one: string, other: string) {
  return `${count} ${count === 1 ? one : other}`;
}

const retryKey = (importId: string, mode: ImportMode) => `${importId}:${mode}`;

/**
 * Step 1 "Import" (spec Feature 1, step 1): upload the Abrechnungsdatei (the
 * backend also registers it as RZH evidence), then "Alle importieren" runs the
 * four Pflegekonten one after the other. RZH sometimes returns a month in two
 * files: "Weitere Datei hochladen" adds one, and its accounts run right away
 * (Michael, 17 Dec 2026: one place to upload). Results and failures stay
 * inline, per file, and come back after a reload from GET /dashboard/summary
 * and GET /imports/{id}/failures.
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

  const [adding, setAdding] = useState(false);
  const [chosen, setChosen] = useState<File | null>(null);
  const [uploaded, setUploaded] = useState<UploadResult | null>(null);
  const [phase, setPhase] = useState<Phase>("idle");
  const [fileError, setFileError] = useState<string | null>(null);
  const [prepared, setPrepared] = useState<PreparedFile | null>(null);
  const [runs, setRuns] = useState<AccountRuns>({});
  const [retried, setRetried] = useState<Set<string>>(new Set());
  const [running, setRunning] = useState(false);
  const [announcement, setAnnouncement] = useState("");
  /** "same": the file was already uploaded, nothing new (review PR 8, N4). "added": a further file of the month. */
  const [notice, setNotice] = useState<Notice>(null);

  const files = monthFiles(summary);
  const rows = accountRows(summary, runs);
  const pending = rows.filter((row) => row.pending);
  const toRun = pendingRuns(files);
  // Nothing ran yet on any file of the month.
  const allOpen = toRun.length === files.length * IMPORT_ORDER.length;
  const busy = running || phase !== "idle";
  // The file prepared on this visit is listed until the summary knows it too.
  const preparedOnly = prepared && !files.some((file) => file.importId === prepared.importId) ? prepared : null;
  const hasFiles = files.length > 0 || preparedOnly !== null;
  const showDropZone = !hasFiles || adding;
  const line = filesLine(summary);
  const conflictCount = samePeriodConflictCount(summary);
  const gapCount = verordnungGapCount(summary);

  const setRun = (mode: ImportMode, run: AccountRun | null) =>
    setRuns((previous) => {
      const next = { ...previous };
      if (run) next[mode] = run;
      else delete next[mode];
      return next;
    });

  // ---------- import runs ----------

  /** process_pdf for each (account, file), account by account; one failing does not stop the others. */
  const runImports = async (work: PendingRun[]) => {
    if (work.length === 0) return;
    const modes = IMPORT_ORDER.filter((mode) => work.some((item) => item.mode === mode));
    onBusyChange(true);
    setRunning(true);
    setRuns((previous) => queueRuns(previous, modes));
    let failedAccounts = 0;
    for (const mode of modes) {
      setRun(mode, { status: "running" });
      const failedIds: string[] = [];
      let message = "";
      for (const item of work.filter((w) => w.mode === mode)) {
        try {
          await processPdfAPI({ file_name: item.fileName, abrechnungsmonat: month, mode, import_id: item.importId });
        } catch (error) {
          failedIds.push(item.importId);
          message = importErrorText(error, "process");
        }
        void queryClient.invalidateQueries({ queryKey: ["import-failures", item.importId, mode] });
      }
      // Counts come from the summary: refresh before the row leaves "Wird importiert …".
      await onRefresh();
      if (failedIds.length > 0) {
        failedAccounts += 1;
        setRun(mode, { status: "error", message, importIds: failedIds });
      } else {
        setRun(mode, null);
        setAnnouncement(`${ACCOUNT_LABELS[mode]} importiert.`);
      }
    }
    setRunning(false);
    onBusyChange(false);
    if (failedAccounts === 0) toast.success(`${plural(modes.length, "Pflegekonto", "Pflegekonten")} importiert.`);
    onActionDone();
  };

  /** "Erneut versuchen" on an account row after an error (see retryAction). */
  const retryRun = (row: AccountRow) => {
    const known = [...files, ...(preparedOnly ? [preparedOnly] : [])];
    const action = retryAction(runs[row.mode], row.mode, files, known);
    if (action.kind === "retry-failed") void retryFailed(row.mode, action.importId);
    else void runImports(action.runs);
  };

  const retryFailed = async (mode: ImportMode, importId: string) => {
    onBusyChange(true);
    setRunning(true);
    setRun(mode, { status: "running" });
    try {
      await retryFailedImportAPI(importId, mode);
      await onRefresh();
      await queryClient.invalidateQueries({ queryKey: ["import-failures", importId, mode] });
      setRetried((previous) => new Set(previous).add(retryKey(importId, mode)));
      setRun(mode, null);
    } catch (error) {
      // Shown at that file's failures, whose "Erneut versuchen" tries the same again.
      setRun(mode, { status: "error", message: importErrorText(error, "process"), retryFailedId: importId });
    }
    setRunning(false);
    onBusyChange(false);
    onActionDone();
  };

  /** An entry was closed "ohne Übernahme" (or the list was out of date): counts and that file's list change. */
  const failureClosed = async (importId: string, mode: ImportMode) => {
    onBusyChange(true);
    try {
      await onRefresh();
      await queryClient.invalidateQueries({ queryKey: ["import-failures", importId, mode] });
    } finally {
      onBusyChange(false);
    }
    onActionDone();
  };

  /** A same-period conflict was resolved: drafts change, so the page refreshes like after an import. */
  const conflictResolved = async () => {
    onBusyChange(true);
    try {
      await onRefresh();
    } finally {
      onBusyChange(false);
    }
    onActionDone();
  };

  // ---------- upload and prepare ----------

  /** Returns the new file when it is a further file of the month: its accounts run right away. */
  const prepare = async (file: File, upload: UploadResult): Promise<PreparedFile | null> => {
    setPhase("preparing");
    setNotice(null);
    const knownIds = files.map((f) => f.importId);
    let further: PreparedFile | null = null;
    try {
      const result = await preparePdfAPI({
        file_name: upload.filename,
        abrechnungsmonat: month,
        display_name: upload.display_name ?? file.name,
      });
      const preparedFile: PreparedFile = {
        importId: result.import_id,
        fileName: upload.filename,
        displayName: result.display_name ?? upload.display_name ?? file.name,
      };
      // Older backends don't say: the same import id is the same file.
      const same = result.already_uploaded ?? knownIds.includes(result.import_id);
      const monthFileCount = result.month_files ?? knownIds.length + (same ? 0 : 1);
      setPrepared(preparedFile);
      setAdding(false);
      setChosen(null);
      setUploaded(null);
      setFileError(null);
      if (same) setNotice("same");
      else if (monthFileCount > 1) {
        setNotice("added");
        further = preparedFile;
      } else toast.success("Abrechnungsdatei hochgeladen.");
      await onRefresh();
    } catch (error) {
      // The uploaded file is kept: "Erneut versuchen" only prepares again.
      setFileError(importErrorText(error, "prepare"));
    } finally {
      setPhase("idle");
    }
    return further;
  };

  const upload = async (file: File): Promise<PreparedFile | null> => {
    const problem = fileProblem(file);
    if (problem) {
      setChosen(null);
      setUploaded(null);
      setFileError(problem);
      return null;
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
      return null;
    }
    return prepare(file, result);
  };

  /** Upload and prepare (the month select is locked meanwhile), then import a further file. */
  const track = async (work: () => Promise<PreparedFile | null>) => {
    onBusyChange(true);
    let further: PreparedFile | null = null;
    try {
      further = await work();
    } finally {
      onBusyChange(false);
    }
    if (further) await runImports(runsForFile(further));
  };

  const chooseFile = (file: File) => void track(() => upload(file));

  const retryFile = () => {
    if (!chosen) return;
    if (uploaded) void track(() => prepare(chosen, uploaded));
    else void track(() => upload(chosen));
  };

  // ---------- render ----------

  const fileErrorId = "import-datei-fehler";
  const busyText = phase === "uploading" ? "Datei wird hochgeladen …" : phase === "preparing" ? "Datei wird vorbereitet …" : null;

  // M4: "Weitere Datei hochladen" sits in the (last) file row, not on a line of its own.
  const addFile = !adding && (
    <Button
      variant="link"
      size="sm"
      className="ml-auto h-auto px-0"
      disabled={busy}
      onClick={() => {
        setAdding(true);
        setFileError(null);
        setNotice(null);
      }}
    >
      <Plus aria-hidden="true" />
      Weitere Datei hochladen
    </Button>
  );

  return (
    <div className="flex flex-col gap-4">
      {hasFiles && (
        <div className="rounded-lg border border-border-default bg-surface-subtle">
          <ul className="divide-y divide-border-subtle" aria-label={`Abrechnungsdateien für ${monthLabel}`}>
            {files.map((file, index) => {
              const count = fileCountText(file);
              const last = index === files.length - 1 && !preparedOnly;
              return (
                <li key={file.importId} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3">
                  <FileText className="size-4 shrink-0 text-text-secondary" strokeWidth={1.75} aria-hidden="true" />
                  <span className="min-w-0 flex-1 truncate text-table font-medium text-text-primary" title={file.displayName}>
                    {file.displayName}
                  </span>
                  {count && <span className="text-table text-text-secondary tabular-nums">{count}</span>}
                  {last && addFile}
                </li>
              );
            })}
            {preparedOnly && (
              <li className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3">
                <FileText className="size-4 shrink-0 text-text-secondary" strokeWidth={1.75} aria-hidden="true" />
                <span className="min-w-0 flex-1 truncate text-table font-medium text-text-primary">{preparedOnly.displayName}</span>
                {addFile}
              </li>
            )}
          </ul>
          {line && (
            <div className="border-t border-border-subtle px-4 py-2 text-label text-text-secondary tabular-nums">{line}</div>
          )}
        </div>
      )}

      {showDropZone && (
        <div className="flex flex-col gap-3">
          <PdfDropZone
            title={hasFiles ? `Weitere Abrechnungsdatei für ${monthLabel} hochladen` : `Abrechnungsdatei für ${monthLabel} hochladen`}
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
          {adding && (
            <Button
              variant="link"
              size="sm"
              className="h-auto w-fit px-0"
              disabled={busy}
              onClick={() => {
                setAdding(false);
                setChosen(null);
                setUploaded(null);
                setFileError(null);
              }}
            >
              Abbrechen
            </Button>
          )}
        </div>
      )}

      {notice === "same" && !adding && (
        <Alert role="status">
          <Info aria-hidden="true" />
          <AlertDescription>
            {pending.length === 0
              ? `Diese Datei ist für ${monthLabel} bereits importiert. Es wurde nichts doppelt angelegt.`
              : `Diese Datei ist für ${monthLabel} bereits hochgeladen. Importieren Sie die übrigen Pflegekonten.`}
          </AlertDescription>
        </Alert>
      )}
      {notice === "added" && !adding && (
        <Alert role="status">
          <Info aria-hidden="true" />
          <AlertDescription>Weitere Abrechnungsdatei für {monthLabel} hochgeladen.</AlertDescription>
        </Alert>
      )}

      {hasFiles && (
        <>
          <ul className="divide-y divide-border-subtle rounded-lg border border-border-default" aria-label="Pflegekonten">
            {rows.map((row) => (
              <AccountRowItem
                key={row.mode}
                row={row}
                showFileNames={files.length > 1}
                retried={retried}
                busy={busy}
                onRetryFailed={(importId) => retryFailed(row.mode, importId)}
                onRetryRun={() => retryRun(row)}
                onFailureClosed={(importId) => failureClosed(importId, row.mode)}
              />
            ))}
          </ul>
          <p className="sr-only" aria-live="polite">
            {announcement}
          </p>
          {toRun.length > 0 && (
            // M3: the step's primary sits right, its note left (same row as "Weiter" on the other steps).
            <div className="flex flex-col-reverse gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
              <p className="text-label text-text-secondary">
                {!running && !allOpen && `${plural(pending.length, "Pflegekonto ist", "Pflegekonten sind")} noch nicht importiert.`}
              </p>
              <Button onClick={() => runImports(toRun)} disabled={busy} aria-busy={running} className="sm:ml-auto">
                {running && <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden="true" />}
                {running ? "Wird importiert …" : allOpen ? "Alle importieren" : "Übrige importieren"}
              </Button>
            </div>
          )}
          {conflictCount > 0 && (
            <SamePeriodConflicts month={month} count={conflictCount} disabled={busy} onResolved={conflictResolved} />
          )}
          {gapCount > 0 && <VerordnungGaps month={month} count={gapCount} />}
        </>
      )}
    </div>
  );
}

function AccountRowItem({
  row,
  showFileNames,
  retried,
  busy,
  onRetryFailed,
  onRetryRun,
  onFailureClosed,
}: {
  row: AccountRow;
  /** Two or more files: each failures list under its file's name. */
  showFileNames: boolean;
  retried: Set<string>;
  busy: boolean;
  onRetryFailed: (importId: string) => void;
  onRetryRun: () => void;
  onFailureClosed: (importId: string) => Promise<void>;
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
        <div className="flex flex-col gap-2 sm:pl-7">
          <p className="text-label text-danger-foreground" role="alert">
            {row.error}
          </p>
          <Button variant="outline" size="sm" className="w-fit" onClick={onRetryRun} disabled={busy}>
            <RotateCcw aria-hidden="true" />
            Erneut versuchen
          </Button>
        </div>
      )}
      {!row.error &&
        row.failureFiles.map((file) => (
          <FileFailures
            key={file.importId}
            row={row}
            file={file}
            showFileName={showFileNames}
            retried={retried.has(retryKey(file.importId, row.mode))}
            busy={busy}
            onRetry={() => onRetryFailed(file.importId)}
            onClosed={() => onFailureClosed(file.importId)}
          />
        ))}
    </li>
  );
}

/**
 * The failed sections of one account on one file, with "Erneut versuchen" for
 * that file and "Ohne Übernahme abschließen" for each entry.
 */
function FileFailures({
  row,
  file,
  showFileName,
  retried,
  busy,
  onRetry,
  onClosed,
}: {
  row: AccountRow;
  file: FailureFile;
  showFileName: boolean;
  retried: boolean;
  busy: boolean;
  onRetry: () => void;
  onClosed: () => Promise<void>;
}) {
  const [closing, setClosing] = useState<ImportFailure | null>(null);
  const failures = useQuery({
    queryKey: ["import-failures", file.importId, row.mode, file.failedOpen],
    queryFn: () => getImportFailuresAPI(file.importId, row.mode),
    // Patient names are read from the PDF on request: don't keep them around.
    staleTime: 0,
    gcTime: 0,
  });

  return (
    <div className="flex flex-col gap-2 sm:pl-7">
      {showFileName && (
        <p className="flex items-center gap-2 text-label font-medium text-text-primary">
          <FileText className="size-3.5 shrink-0 text-text-secondary" strokeWidth={1.75} aria-hidden="true" />
          <span className="min-w-0 truncate">{file.displayName}</span>
        </p>
      )}
      {failures.isPending ? (
        <div className="flex flex-col gap-2" aria-hidden="true">
          {Array.from({ length: Math.min(file.failedOpen, 3) }).map((_, i) => (
            <DecisionCardSkeleton key={i} />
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
        <ImportFailureList failures={failures.data.failures} onCloseFailure={setClosing} disabled={busy} />
      )}
      {file.error && (
        <p className="text-label text-danger-foreground" role="alert">
          {file.error}
        </p>
      )}
      {retried && !file.error && (
        <p className="text-label text-text-secondary">
          Wenn ein Eintrag weiterhin nicht übernommen wird, wenden Sie sich an die Systembetreuung.
        </p>
      )}
      <Button variant="outline" size="sm" className="w-fit" onClick={onRetry} disabled={busy}>
        <RotateCcw aria-hidden="true" />
        Erneut versuchen
        <span className="sr-only">
          : {row.label}
          {showFileName ? `, ${file.displayName}` : ""}
        </span>
      </Button>
      <CloseFailureDialog
        importId={file.importId}
        mode={row.mode}
        failure={closing}
        onOpenChange={(open) => !open && setClosing(null)}
        onDone={onClosed}
      />
    </div>
  );
}
