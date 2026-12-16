"use client";

import { useQuery } from "@tanstack/react-query";

import { listPatientsAPI, listPreviousImportsAPI, getBillingPatientsAPI } from "@/lib/api";
import { NumberPanel } from "@/components/ui/number-panel";

const countFormat = new Intl.NumberFormat("de-DE");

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
    <NumberPanel
      items={[
        {
          label: "Offene Privatabrechnungen",
          value: openPending,
          hint:
            patientsWithOpenBilling !== null
              ? `bei ${countFormat.format(patientsWithOpenBilling)} ${patientsWithOpenBilling === 1 ? "Patient" : "Patienten"}`
              : undefined,
          isLoading: billingPatientsQuery.isLoading,
          href: "/rechnungsverwaltung",
        },
        {
          label: "Patienten gesamt",
          value: patientsQuery.data?.length ?? null,
          isLoading: patientsQuery.isLoading,
          href: "/patients",
        },
        {
          label: "Importierte Dateien",
          value: importsQuery.data?.length ?? null,
          isLoading: importsQuery.isLoading,
          href: "/previous-imports",
        },
        {
          label: "Patienten mit offenen Rechnungen",
          value: patientsWithOpenBilling,
          isLoading: billingPatientsQuery.isLoading,
          href: "/rechnungsverwaltung",
        },
      ]}
    />
  );
}
