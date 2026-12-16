"use client";

import { useQuery } from "@tanstack/react-query";
import { FileText, Users, BarChart3, History, ReceiptText } from "lucide-react";

import { listPatientsAPI, listPreviousImportsAPI, getBillingPatientsAPI } from "@/lib/api";
import { DashboardCard, type DashboardAccent } from "./dashboard-card";

interface Item {
  href: string;
  icon: typeof FileText;
  title: string;
  description: string;
  accent: DashboardAccent;
  span: string;
  stat?: string;
}

export function DashboardGrid() {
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

  const openPending = billingPatientsQuery.data?.reduce((sum, p) => sum + (p.pending_count || 0), 0);

  const items: Item[] = [
    {
      href: "/abrechnungen",
      icon: FileText,
      title: "Privatrechnungen",
      description: "PDF-Abrechnung hochladen und Privatrechnungen erstellen",
      accent: "coral",
      span: "lg:col-span-2",
      stat: openPending !== undefined ? `${openPending} offen` : undefined,
    },
    {
      href: "/patients",
      icon: Users,
      title: "Patienten",
      description: "Patientendaten hinzufügen und bearbeiten",
      accent: "primary",
      span: "lg:col-span-2",
      stat: patientsQuery.data ? `${patientsQuery.data.length}` : undefined,
    },
    {
      href: "/analytics",
      icon: BarChart3,
      title: "Analytics",
      description: "Daten-Analyse und Reports",
      accent: "blue",
      span: "lg:col-span-2",
    },
    {
      href: "/previous-imports",
      icon: History,
      title: "Zuvor importierte Dateien",
      description: "Bereits importierte Abrechnungsdateien erneut importieren",
      accent: "green",
      span: "lg:col-span-3",
      stat: importsQuery.data ? `${importsQuery.data.length} Dateien` : undefined,
    },
    {
      href: "/rechnungsverwaltung",
      icon: ReceiptText,
      title: "Rechnungsverwaltung",
      description: "Rechnungsdetails bearbeiten und PDFs generieren",
      accent: "amber",
      span: "lg:col-span-3",
    },
  ];

  return (
    <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-6">
      {items.map((item) => (
        <DashboardCard key={item.href} {...item} className={item.span} />
      ))}
    </div>
  );
}
