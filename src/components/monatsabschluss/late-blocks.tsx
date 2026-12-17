"use client";

import { useId, useRef, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { CircleAlert, CircleCheck, Loader2, TriangleAlert } from "lucide-react";

import {
  closeLateBlockAPI,
  createNachberechnungAPI,
  getLateBlocksAPI,
  type LateBlockConflict,
  type ResolvedLateBlock,
} from "@/lib/api";
import { billingMonthLabel } from "@/lib/billing-month";
import {
  CLOSE_REASON_SUGGESTIONS,
  closedToast,
  euro,
  existingInvoiceText,
  figuresOf,
  kassenanteilProblem,
  lateBlockRefusal,
  nachberechnungTitle,
  nachberechnungToast,
  openHeading,
  periodText,
  prefillKassenanteilCents,
  privatanteilCents,
  resolvedText,
  serviceMonthText,
  type LateBlockRefusal,
} from "@/lib/late-blocks";
import { REASON_MAX, cleanReason, reasonProblem } from "@/lib/storno";
import { toast } from "@/lib/toast";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { MoneyInput } from "@/components/ui/money-input";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";

type Action = { kind: "nachberechnung" | "close"; block: LateBlockConflict };

export const lateBlocksKey = (month: string) => ["sgbxi-late-blocks", month] as const;

/**
 * Step 3: SGB XI blocks RZH billed late for a service month that already has an SGB XI block
 * (backend PR 16, app/late_sgbxi.py). Each open one is billed as a Nachberechnung or closed
 * without invoice; below, the month's resolved ones ("Erledigt"). The step is done only when no
 * block is open (dashboard `corrections.late_blocks_held_back`).
 */
export function LateBlocks({
  month,
  count,
  offerIssue,
  onResolved,
}: {
  month: string;
  /** Held back + resolved, from the summary: the list is only read when there is something, and refetched when it changes. */
  count: number;
  /** Step 4 is done: offer issuing the Nachberechnung at once instead of a draft. */
  offerIssue: boolean;
  /** After an answer: refresh drafts and the month's state. */
  onResolved: () => Promise<unknown>;
}) {
  const [action, setAction] = useState<Action | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const query = useQuery({
    queryKey: [...lateBlocksKey(month), count],
    queryFn: () => getLateBlocksAPI(month),
    enabled: count > 0,
    // Names and amounts: read on request, not kept around.
    staleTime: 0,
    gcTime: 0,
  });

  if (count === 0) return null;

  const open = query.data?.open ?? [];
  const resolved = query.data?.resolved ?? [];
  if (query.isSuccess && open.length === 0 && resolved.length === 0) return null;

  const done = async () => {
    await Promise.all([onResolved(), query.refetch()]);
    // The answered block is gone: keep keyboard focus in the section.
    headingRef.current?.focus({ preventScroll: true });
  };

  const reloadAfterRefusal = () => void Promise.all([onResolved(), query.refetch()]);

  return (
    <section id="nachgereicht" className="flex flex-col gap-3" aria-labelledby="nachgereicht-titel">
      <h3
        id="nachgereicht-titel"
        ref={headingRef}
        tabIndex={-1}
        className="flex items-center gap-2 text-table font-semibold text-text-primary outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
      >
        {query.isSuccess && open.length === 0 ? (
          <>
            <CircleCheck className="size-4 shrink-0 text-green" strokeWidth={2} aria-hidden="true" />
            Nachgereichte Leistungen entschieden
          </>
        ) : (
          <>
            <CircleAlert className="size-4 shrink-0 text-warning-foreground" strokeWidth={2} aria-hidden="true" />
            {query.isSuccess ? openHeading(open.length) : "Nachgereichte Leistungen"}
          </>
        )}
      </h3>

      {query.isPending ? (
        <div className="flex flex-col gap-2" role="status" aria-label="Nachgereichte Leistungen werden geladen">
          {Array.from({ length: Math.min(count, 2) }).map((_, i) => (
            <Skeleton key={i} className="h-36 w-full rounded-lg" />
          ))}
        </div>
      ) : query.isError ? (
        <Alert variant="destructive" role="alert">
          <CircleAlert aria-hidden="true" />
          <AlertDescription className="flex flex-col items-start gap-3">
            <span>Die nachgereichten Leistungen für {billingMonthLabel(month)} konnten nicht geladen werden.</span>
            <Button variant="outline" className="text-text-primary" onClick={() => query.refetch()}>
              Erneut versuchen
            </Button>
          </AlertDescription>
        </Alert>
      ) : (
        <>
          {open.length > 0 && (
            <ul className="flex flex-col gap-3" aria-label="Zu entscheiden">
              {open.map((block) => (
                <OpenItem key={block.care_event_id} block={block} onAction={setAction} />
              ))}
            </ul>
          )}
          {resolved.length > 0 && <ResolvedList rows={resolved} titled={open.length > 0} />}
        </>
      )}

      <Dialog open={!!action} onOpenChange={(isOpen) => !isOpen && setAction(null)}>
        <DialogContent className="sm:max-w-lg">
          {/* Keyed: every opening starts from the block's own values. */}
          {action?.kind === "nachberechnung" && (
            <NachberechnungForm
              key={action.block.care_event_id}
              block={action.block}
              month={month}
              offerIssue={offerIssue}
              onClose={() => setAction(null)}
              onDone={done}
              onReload={reloadAfterRefusal}
            />
          )}
          {action?.kind === "close" && (
            <CloseForm
              key={action.block.care_event_id}
              block={action.block}
              onClose={() => setAction(null)}
              onDone={done}
              onReload={reloadAfterRefusal}
            />
          )}
        </DialogContent>
      </Dialog>
    </section>
  );
}

function OpenItem({ block, onAction }: { block: LateBlockConflict; onAction: (action: Action) => void }) {
  const figures = figuresOf(block);
  const name = block.patient_name;
  return (
    <li className="flex flex-col gap-3 rounded-lg border border-border-default px-4 py-3">
      <p className="text-table">
        <span className="font-medium text-text-primary">{name}</span>
        <span className="text-text-secondary tabular-nums">
          {" · "}Leistungsmonat {serviceMonthText(block)} · {periodText(block)}
        </span>
      </p>
      <dl className="flex flex-wrap gap-x-6 gap-y-1 text-label tabular-nums">
        <div className="flex gap-1.5">
          <dt className="text-text-secondary">Summe</dt>
          <dd className="font-medium text-text-primary">{euro(figures.totalCents)}</dd>
        </div>
        <div className="flex gap-1.5">
          <dt className="text-text-secondary">RZH-Kassenanteil</dt>
          <dd className="font-medium text-text-primary">{euro(figures.rzhKassenanteilCents)}</dd>
        </div>
        <div>
          <dt className="sr-only">Bestehende Rechnung</dt>
          <dd className="text-text-secondary">{existingInvoiceText(block)}</dd>
        </div>
      </dl>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" onClick={() => onAction({ kind: "nachberechnung", block })}>
          Als Nachberechnung abrechnen
          <span className="sr-only">: {name}, {serviceMonthText(block)}</span>
        </Button>
        <Button size="sm" variant="outline" onClick={() => onAction({ kind: "close", block })}>
          Ohne Rechnung abschließen
          <span className="sr-only">: {name}, {serviceMonthText(block)}</span>
        </Button>
      </div>
    </li>
  );
}

function ResolvedList({ rows, titled }: { rows: ResolvedLateBlock[]; titled: boolean }) {
  return (
    <div className="flex flex-col gap-1.5">
      {/* Without open blocks the section heading already says they are decided. */}
      {titled && <h4 className="text-label font-semibold text-text-secondary">Erledigt</h4>}
      <ul className="flex flex-col divide-y divide-border-subtle rounded-lg border border-border-subtle" aria-label="Erledigt">
        {rows.map((row) => (
          <li key={row.care_event_id} className="flex items-start gap-2 px-4 py-2 text-label">
            <CircleCheck className="mt-0.5 size-3.5 shrink-0 text-green" strokeWidth={2} aria-hidden="true" />
            <span className="min-w-0">
              <span className="font-medium text-text-primary">{row.patient_name}</span>
              <span className="text-text-secondary tabular-nums">
                {" · "}Leistungsmonat {serviceMonthText({ service_month: row.service_month ?? "", service_month_label: row.nachberechnung?.service_month_label })}
                {" · "}
                {resolvedText(row)}
              </span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Patient, Leistungsmonat with period and the amount: every confirmation names them (Michael). */
function BlockFacts({ block, children }: { block: LateBlockConflict; children?: React.ReactNode }) {
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 rounded-lg border border-border-subtle bg-surface-subtle px-4 py-3 text-table tabular-nums">
      <dt className="text-text-secondary">Patient</dt>
      <dd className="font-medium text-text-primary">{block.patient_name}</dd>
      <dt className="text-text-secondary">Leistungsmonat</dt>
      <dd className="text-text-primary">
        {serviceMonthText(block)} · {periodText(block)}
      </dd>
      {children}
    </dl>
  );
}

function RefusalAlert({ refusal }: { refusal: LateBlockRefusal }) {
  const warn = refusal.kind === "reload" || refusal.kind === "same_period_open";
  return (
    <Alert variant={warn ? "warning" : "destructive"} role="alert">
      {warn ? <TriangleAlert aria-hidden="true" /> : <CircleAlert aria-hidden="true" />}
      <AlertDescription>{refusal.message}</AlertDescription>
    </Alert>
  );
}

function NachberechnungForm({
  block,
  month,
  offerIssue,
  onClose,
  onDone,
  onReload,
}: {
  block: LateBlockConflict;
  month: string;
  offerIssue: boolean;
  onClose: () => void;
  onDone: () => Promise<void>;
  onReload: () => void;
}) {
  const inputId = useId();
  const inputErrorId = useId();
  const checkId = useId();
  const checkErrorId = useId();
  const issueId = useId();
  const figures = figuresOf(block);
  const [kassenanteil, setKassenanteil] = useState<number | null>(prefillKassenanteilCents(figures) / 100);
  const [checked, setChecked] = useState(false);
  const [issue, setIssue] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [refusal, setRefusal] = useState<LateBlockRefusal | null>(null);
  const checkRef = useRef<HTMLButtonElement>(null);

  const kassenanteilCents = kassenanteil === null ? null : Math.round(kassenanteil * 100);
  const amountProblem = kassenanteilProblem(kassenanteilCents, figures.totalCents);
  const privat = kassenanteilCents === null || amountProblem ? null : privatanteilCents(figures, kassenanteilCents);
  const changedFromRzh = kassenanteilCents !== null && kassenanteilCents !== figures.rzhKassenanteilCents;
  const billedIn = block.invoicing_month || month;
  const blocked = refusal?.kind === "reload" || refusal?.kind === "same_period_open";

  const mutation = useMutation({
    mutationFn: () =>
      createNachberechnungAPI(block.care_event_id, {
        kassenanteil_cents: kassenanteilCents ?? 0,
        issue: offerIssue && issue,
        expected_sum_total_cents: figures.totalCents,
      }),
    onMutate: () => setRefusal(null),
    onSuccess: async (result) => {
      const message = nachberechnungToast(block, result, offerIssue && issue);
      if (message.kind === "success") toast.success(message.text);
      else toast.warning(message.text);
      onClose();
      await onDone();
    },
    onError: (error) => {
      const outcome = lateBlockRefusal(error, "Die Nachberechnung konnte nicht angelegt werden. Bitte versuchen Sie es erneut.");
      setRefusal(outcome);
      if (outcome.kind === "reload") onReload();
    },
  });

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    setSubmitted(true);
    if (mutation.isPending || blocked) return;
    if (amountProblem) {
      document.getElementById(inputId)?.focus();
      return;
    }
    if (!checked) {
      checkRef.current?.focus();
      return;
    }
    mutation.mutate();
  };

  const showAmountProblem = submitted && amountProblem;
  const showCheckProblem = submitted && !amountProblem && !checked;

  return (
    <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
      <DialogHeader>
        <DialogTitle>Als Nachberechnung abrechnen?</DialogTitle>
        <DialogDescription>{nachberechnungTitle(block, serviceMonthText(block))}</DialogDescription>
      </DialogHeader>

      <BlockFacts block={block}>
        <dt className="text-text-secondary">Abgerechnet in</dt>
        <dd className="text-text-primary">{billingMonthLabel(billedIn)}</dd>
        <dt className="text-text-secondary">Summe</dt>
        <dd className="font-medium text-text-primary">{euro(figures.totalCents)}</dd>
      </BlockFacts>

      <div className="flex flex-col gap-1.5">
        <div className="flex items-baseline justify-between gap-3">
          <Label htmlFor={inputId}>Kassenanteil</Label>
          {changedFromRzh && (
            <span className="text-caption text-text-secondary tabular-nums">laut RZH {euro(figures.rzhKassenanteilCents)}</span>
          )}
        </div>
        <MoneyInput
          id={inputId}
          value={kassenanteil}
          onValueChange={(value) => {
            setKassenanteil(value);
            setChecked(false);
          }}
          autoFocus
          className="tabular-nums"
          disabled={mutation.isPending || blocked}
          aria-invalid={showAmountProblem ? true : undefined}
          aria-describedby={showAmountProblem ? inputErrorId : undefined}
        />
        {showAmountProblem && (
          <p id={inputErrorId} className="text-label text-danger-foreground">
            {amountProblem}
          </p>
        )}
      </div>

      <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 text-table tabular-nums" aria-live="polite">
        <dt className="text-text-secondary">Investitionskosten (6 %)</dt>
        <dd className="text-right text-text-primary">{euro(figures.investmentCents)}</dd>
        <dt className="font-semibold text-text-primary">
          Privatanteil <span className="font-normal text-text-secondary">ohne Leistungspaket</span>
        </dt>
        <dd className="text-right font-semibold text-text-primary">{privat === null ? "–" : euro(privat)}</dd>
      </dl>

      <div className="flex flex-col gap-2">
        <div className="flex items-center gap-2">
          <Checkbox
            id={checkId}
            ref={checkRef}
            checked={checked}
            onCheckedChange={(value) => setChecked(value === true)}
            disabled={mutation.isPending || blocked}
            aria-invalid={showCheckProblem ? true : undefined}
            aria-describedby={showCheckProblem ? checkErrorId : undefined}
          />
          <Label htmlFor={checkId}>Kassenanteil geprüft</Label>
        </div>
        {showCheckProblem && (
          <p id={checkErrorId} className="text-label text-danger-foreground">
            Bitte bestätigen Sie, dass Sie den Kassenanteil geprüft haben.
          </p>
        )}
        {offerIssue && (
          <div className="flex items-center gap-2">
            <Checkbox
              id={issueId}
              checked={issue}
              onCheckedChange={(value) => setIssue(value === true)}
              disabled={mutation.isPending || blocked}
            />
            <Label htmlFor={issueId}>Gleich ausstellen (feste Rechnungsnummer und PDF)</Label>
          </div>
        )}
      </div>

      {refusal && <RefusalAlert refusal={refusal} />}

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose} disabled={mutation.isPending}>
          {blocked ? "Schließen" : "Abbrechen"}
        </Button>
        {!blocked && (
          <Button type="submit" disabled={mutation.isPending}>
            {mutation.isPending && <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden="true" />}
            {offerIssue && issue ? "Abrechnen und ausstellen" : "Als Nachberechnung abrechnen"}
          </Button>
        )}
      </DialogFooter>
    </form>
  );
}

function CloseForm({
  block,
  onClose,
  onDone,
  onReload,
}: {
  block: LateBlockConflict;
  onClose: () => void;
  onDone: () => Promise<void>;
  onReload: () => void;
}) {
  const reasonId = useId();
  const errorId = useId();
  const figures = figuresOf(block);
  const [reason, setReason] = useState("");
  const [touched, setTouched] = useState(false);
  const [refusal, setRefusal] = useState<LateBlockRefusal | null>(null);
  const textRef = useRef<HTMLTextAreaElement>(null);

  const problem = reasonProblem(reason);
  const showProblem = touched && problem;
  const length = cleanReason(reason).length;
  const blocked = refusal?.kind === "reload" || refusal?.kind === "same_period_open";

  const mutation = useMutation({
    mutationFn: () =>
      closeLateBlockAPI(block.care_event_id, { reason: cleanReason(reason), expected_sum_total_cents: figures.totalCents }),
    onMutate: () => setRefusal(null),
    onSuccess: async () => {
      toast.success(closedToast(block, figures.totalCents));
      onClose();
      await onDone();
    },
    onError: (error) => {
      const outcome = lateBlockRefusal(error, "Die Leistungen konnten nicht abgeschlossen werden. Bitte versuchen Sie es erneut.");
      setRefusal(outcome);
      if (outcome.kind === "reload") onReload();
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
        <DialogTitle>Ohne Rechnung abschließen?</DialogTitle>
        <DialogDescription>Für diese Leistungen wird keine Rechnung erstellt.</DialogDescription>
      </DialogHeader>

      <BlockFacts block={block}>
        <dt className="text-text-secondary">Summe</dt>
        <dd className="font-medium text-text-primary">{euro(figures.totalCents)}</dd>
      </BlockFacts>

      <div className="flex flex-col gap-1.5">
        <div className="flex items-baseline justify-between gap-3">
          <Label htmlFor={reasonId}>Grund</Label>
          <span className="text-caption text-text-secondary tabular-nums" aria-hidden="true">
            {length} / {REASON_MAX}
          </span>
        </div>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Grund übernehmen">
          {CLOSE_REASON_SUGGESTIONS.map((text) => (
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
            if (refusal?.kind === "input") setRefusal(null);
          }}
          onBlur={() => reason && setTouched(true)}
        />
        {showProblem && (
          <p id={errorId} className="text-label text-danger-foreground">
            {problem}
          </p>
        )}
      </div>

      {refusal && <RefusalAlert refusal={refusal} />}

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose} disabled={mutation.isPending}>
          {blocked ? "Schließen" : "Abbrechen"}
        </Button>
        {!blocked && (
          <Button type="submit" disabled={mutation.isPending}>
            {mutation.isPending && <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden="true" />}
            Ohne Rechnung abschließen
          </Button>
        )}
      </DialogFooter>
    </form>
  );
}
