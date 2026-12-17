"use client";

import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";

import { listSgbxiDraftsAPI, prepareSgbxiInvoicesAPI, type SgbxiDrafts } from "@/lib/api";
import { packetBlockFromError, packetBlockFromPatients, type PacketBlock } from "@/lib/service-packet";

export const draftsKey = (month: string) => ["sgbxi-drafts", month] as const;

type PrepareState =
  | { status: "idle" | "running" }
  | { status: "done"; created: number }
  | { status: "blocked"; block: PacketBlock }
  | { status: "failed" };

export interface MonthDrafts {
  /** GET /sgbxi-invoices/drafts: rows still to issue (drafts and failed issues). */
  data: SgbxiDrafts | undefined;
  isPending: boolean;
  isError: boolean;
  refetch: () => Promise<unknown>;
  /** Creating the drafts (D3) is still running. */
  preparing: boolean;
  /** Drafts created by this visit's prepare ("davon 3 neu"), null before. */
  created: number | null;
  /** Prepare failed for another reason than the Leistungspaket. */
  prepareFailed: boolean;
  /** Leistungspaket block: from prepare's 409, else from the drafts list. */
  packetBlock: PacketBlock | null;
  /** Prepare stopped at the Leistungspaket; once fixed, the drafts must be created again. */
  prepareBlocked: boolean;
  /** Creates the drafts again (after "Erneut versuchen" or fixing a patient). */
  prepareAgain: () => void;
  /**
   * After step 1 took over new entries: creates the drafts again, but only when step 3 or 4
   * already created them on this visit (review PR 9, nit 8). Otherwise opening the step does it.
   */
  refreshAfterImport: () => void;
}

/**
 * Drafts of one Abrechnungsmonat for steps 3 and 4. When `active` turns true
 * (step 3 or 4 opened), the drafts are created once per month and visit
 * (POST /sgbxi-invoices/prepare, idempotent, no numbers; spec D3); after that,
 * and on every refresh, the list is read without writing
 * (GET /sgbxi-invoices/drafts).
 */
export function useMonthDrafts(month: string, active: boolean, onPrepared: () => void): MonthDrafts {
  const queryClient = useQueryClient();
  const [prepare, setPrepare] = useState<{ month: string; state: PrepareState } | null>(null);
  const prepareState: PrepareState = prepare?.month === month ? prepare.state : { status: "idle" };
  const onPreparedRef = useRef(onPrepared);
  useEffect(() => {
    onPreparedRef.current = onPrepared;
  });

  const run = async (target: string) => {
    setPrepare({ month: target, state: { status: "running" } });
    let state: PrepareState;
    try {
      const result = await prepareSgbxiInvoicesAPI(target);
      state = { status: "done", created: result.created };
    } catch (error) {
      const block = packetBlockFromError(error);
      state = block ? { status: "blocked", block } : { status: "failed" };
    }
    setPrepare((current) => (current?.month === target ? { month: target, state } : current));
    await queryClient.invalidateQueries({ queryKey: draftsKey(target) });
    onPreparedRef.current();
  };

  // Once per month and visit, when step 3 or 4 is opened.
  const started = useRef(new Set<string>());
  useEffect(() => {
    if (!active || started.current.has(month)) return;
    started.current.add(month);
    void run(month);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- run is stable for this purpose; keyed by month
  }, [active, month]);

  const settled = prepareState.status !== "idle" && prepareState.status !== "running";
  const query = useQuery({
    queryKey: draftsKey(month),
    queryFn: () => listSgbxiDraftsAPI(month),
    // Read after prepare, so the list never shows the state before it.
    enabled: active && settled,
  });

  // "Start month missing": the drafts list is the fresh source (a fix on the
  // patient page clears it). "Issued without packet" only comes from prepare
  // and stays until the next prepare.
  const prepareBlock = prepareState.status === "blocked" ? prepareState.block : null;
  const listBlock = packetBlockFromPatients(query.data?.packet_start_missing);
  const packetBlock = prepareBlock?.kind === "issued_without_packet" ? prepareBlock : query.data ? listBlock : prepareBlock;

  return {
    data: query.data,
    isPending: !settled || query.isPending,
    isError: query.isError,
    refetch: query.refetch,
    preparing: prepareState.status === "running",
    created: prepareState.status === "done" ? prepareState.created : null,
    prepareFailed: prepareState.status === "failed",
    packetBlock,
    prepareBlocked: prepareState.status === "blocked",
    prepareAgain: () => void run(month),
    refreshAfterImport: () => {
      if (started.current.has(month)) void run(month);
    },
  };
}
