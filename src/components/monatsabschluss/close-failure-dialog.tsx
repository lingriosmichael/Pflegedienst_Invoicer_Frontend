"use client";

import { useId, useRef, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { CircleAlert, Loader2, TriangleAlert } from "lucide-react";

import { closeImportFailuresAPI, type ImportFailure, type ImportMode } from "@/lib/api";
import { CLOSE_FAILURE_REASON_SUGGESTIONS, closeFailureRefusal, closedFailureToast } from "@/lib/import-step";
import { REASON_MAX, cleanReason, reasonProblem } from "@/lib/storno";
import { toast } from "@/lib/toast";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { failureDetails } from "@/components/import-failure-list";

/**
 * "Ohne Übernahme abschließen" for one failed import entry (QA audit M7):
 * POST /imports/{id}/failures/close with a reason. The entry then no longer
 * counts as open, so step 1 can become "Erledigt". No money effect.
 */
export function CloseFailureDialog({
  importId,
  mode,
  failure,
  onOpenChange,
  onDone,
}: {
  importId: string;
  mode: ImportMode;
  /** The entry to close; null: dialog closed. */
  failure: ImportFailure | null;
  onOpenChange: (open: boolean) => void;
  /** After a close or a refusal that makes the list out of date: refresh summary and list. */
  onDone: () => Promise<void>;
}) {
  return (
    <Dialog open={!!failure} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        {/* Keyed: every opening starts with an empty reason. */}
        {failure && (
          <CloseForm
            key={failure.chunk_id}
            importId={importId}
            mode={mode}
            failure={failure}
            onClose={() => onOpenChange(false)}
            onDone={onDone}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function CloseForm({
  importId,
  mode,
  failure,
  onClose,
  onDone,
}: {
  importId: string;
  mode: ImportMode;
  failure: ImportFailure;
  onClose: () => void;
  onDone: () => Promise<void>;
}) {
  const reasonId = useId();
  const errorId = useId();
  const [reason, setReason] = useState("");
  const [touched, setTouched] = useState(false);
  const [refusal, setRefusal] = useState<{ reload: boolean; message: string } | null>(null);
  const textRef = useRef<HTMLTextAreaElement>(null);

  const problem = reasonProblem(reason);
  const showProblem = touched && problem;
  const length = cleanReason(reason).length;
  const blocked = refusal?.reload === true;
  const details = failureDetails(failure);

  const mutation = useMutation({
    mutationFn: () => closeImportFailuresAPI(importId, { mode, chunk_ids: [failure.chunk_id], reason: cleanReason(reason) }),
    onMutate: () => setRefusal(null),
    onSuccess: async () => {
      toast.success(closedFailureToast(failure.patient_name));
      onClose();
      await onDone();
    },
    onError: (error) => {
      const outcome = closeFailureRefusal(error);
      setRefusal(outcome);
      if (outcome.reload) void onDone();
    },
  });

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    setTouched(true);
    if (problem) {
      textRef.current?.focus();
      return;
    }
    if (mutation.isPending || blocked) return;
    mutation.mutate();
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
      <DialogHeader>
        <DialogTitle>Ohne Übernahme abschließen?</DialogTitle>
        <DialogDescription>
          <span className="font-medium text-text-primary">{failure.patient_name ?? "Patient unbekannt"}</span>
          {details.length > 0 && <span className="tabular-nums">{` · ${details.join(" · ")}`}</span>}
        </DialogDescription>
      </DialogHeader>

      <div className="flex flex-col gap-1.5">
        <div className="flex items-baseline justify-between gap-3">
          <Label htmlFor={reasonId}>Grund</Label>
          <span className="text-caption text-text-secondary tabular-nums" aria-hidden="true">
            {length} / {REASON_MAX}
          </span>
        </div>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Grund übernehmen">
          {CLOSE_FAILURE_REASON_SUGGESTIONS.map((text) => (
            <Button
              key={text}
              type="button"
              variant="outline"
              size="sm"
              aria-pressed={cleanReason(reason) === text}
              className="aria-pressed:border-primary aria-pressed:bg-primary-soft aria-pressed:text-primary"
              disabled={mutation.isPending || blocked}
              onClick={() => {
                setReason(text);
                setTouched(false);
                textRef.current?.focus();
              }}
            >
              {text}
            </Button>
          ))}
        </div>
        <Textarea
          id={reasonId}
          ref={textRef}
          value={reason}
          autoFocus
          rows={3}
          maxLength={REASON_MAX + 200}
          disabled={mutation.isPending || blocked}
          aria-invalid={showProblem ? true : undefined}
          aria-describedby={showProblem ? errorId : undefined}
          onChange={(event) => {
            setReason(event.target.value);
            if (refusal && !refusal.reload) setRefusal(null);
          }}
          onBlur={() => reason && setTouched(true)}
        />
        {showProblem && (
          <p id={errorId} className="text-label text-danger-foreground">
            {problem}
          </p>
        )}
      </div>

      {refusal && (
        <Alert variant={refusal.reload ? "warning" : "destructive"} role="alert">
          {refusal.reload ? <TriangleAlert aria-hidden="true" /> : <CircleAlert aria-hidden="true" />}
          <AlertDescription>{refusal.message}</AlertDescription>
        </Alert>
      )}

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose} disabled={mutation.isPending}>
          {blocked ? "Schließen" : "Abbrechen"}
        </Button>
        {!blocked && (
          <Button type="submit" disabled={mutation.isPending}>
            {mutation.isPending && <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden="true" />}
            Ohne Übernahme abschließen
          </Button>
        )}
      </DialogFooter>
    </form>
  );
}
