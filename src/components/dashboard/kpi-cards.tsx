"use client";

import { useQuery } from "@tanstack/react-query";
import type { LucideIcon } from "lucide-react";
import { Users, ReceiptText, History, UserCheck } from "lucide-react";

import { cn } from "@/lib/utils";
import { listPatientsAPI, listPreviousImportsAPI, getBillingPatientsAPI } from "@/lib/api";
import { Skeleton } from "@/components/ui/skeleton";

interface KpiDefinition {
  label: string;
  icon: LucideIcon;
  tone: "primary" | "green" | "amber" | "blue";
}

const TONE_CLASSES: Record<KpiDefinition["tone"], string> = {
  primary: "bg-primary-soft text-primary",
  green: "bg-green-soft text-green",
  amber: "bg-amber-soft text-amber",
  blue: "bg-blue-soft text-blue",
};

function KpiCard({
  definition,
  value,
  hint,
  isLoading,
}: {
  definition: KpiDefinition;
  value: number | null;
  hint?: string;
  isLoading: boolean;
}) {
  const Icon = definition.icon;
  return (
    <div className="flex items-start gap-3.5 rounded-2xl border border-border-default bg-surface p-4.5 shadow-xs">
      <span className={cn("flex size-10 shrink-0 items-center justify-center rounded-xl", TONE_CLASSES[definition.tone])}>
        <Icon className="size-[18px]" strokeWidth={1.75} />
      </span>
      <div className="flex min-w-0 flex-col gap-0.5">
        <span className="text-[13px] font-medium text-text-secondary">{definition.label}</span>
        {isLoading ? (
          <Skeleton className="h-7 w-12" />
        ) : (
          <span className="font-heading text-2xl leading-tight font-semibold text-foreground">{value ?? "–"}</span>
        )}
        {hint && !isLoading && <span className="text-xs text-text-muted">{hint}</span>}
      </div>
    </div>
  );
}

export function KpiCards() {
  const patientsQuery = useQuery({
    queryKey: ["patients"],
    queryFn: () => listPatientsAPI().then((r) => r.patients || []),
  });

  const billingPatientsQuery = useQuery({
    queryKey: ["billing-patients"],
    queryFn: () => getBillingPatientsAPI().then((r) => r.patients || []),
  });

  const importsQuery = useQuery({
    queryKey: ["previous-imports"],
    queryFn: () => listPreviousImportsAPI().then((r) => r.files || []),
  });

  const openPending = billingPatientsQuery.data?.reduce((sum, p) => sum + (p.pending_count || 0), 0) ?? null;
  const patientsWithOpenBilling = billingPatientsQuery.data?.filter((p) => p.pending_count > 0).length ?? null;

  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
      <KpiCard
        definition={{ label: "Patienten gesamt", icon: Users, tone: "primary" }}
        value={patientsQuery.data?.length ?? null}
        isLoading={patientsQuery.isLoading}
      />
      <KpiCard
        definition={{ label: "Offene Privatabrechnungen", icon: ReceiptText, tone: "amber" }}
        value={openPending}
        hint={patientsWithOpenBilling !== null ? `bei ${patientsWithOpenBilling} Patienten` : undefined}
        isLoading={billingPatientsQuery.isLoading}
      />
      <KpiCard
        definition={{ label: "Letzte Importe", icon: History, tone: "blue" }}
        value={importsQuery.data?.length ?? null}
        hint="importierte Dateien"
        isLoading={importsQuery.isLoading}
      />
      <KpiCard
        definition={{ label: "Patienten mit offenen Rechnungen", icon: UserCheck, tone: "green" }}
        value={patientsWithOpenBilling}
        isLoading={billingPatientsQuery.isLoading}
      />
    </div>
  );
}
