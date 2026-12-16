"use client";

import { useQuery } from "@tanstack/react-query";
import { Upload, Users, ChartNoAxesColumnIncreasing, History, ReceiptText } from "lucide-react";

import { listPatientsAPI, listPreviousImportsAPI, getBillingPatientsAPI } from "@/lib/api";
import { DashboardCard } from "./dashboard-card";

const countFormat = new Intl.NumberFormat("de-DE");

interface Item {
  href: string;
  icon: typeof Upload;
  title: string;
  description: string;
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
      icon: Upload,
      title: "Import",
      description: "Abrechnungsdatei hochladen und Leistungen übernehmen",
      span: "lg:col-span-2",
    },
    {
      href: "/patients",
      icon: Users,
      title: "Patienten",
      description: "Patientendaten hinzufügen und bearbeiten",
      span: "lg:col-span-2",
      stat: patientsQuery.data ? countFormat.format(patientsQuery.data.length) : undefined,
    },
    {
      href: "/analytics",
      icon: ChartNoAxesColumnIncreasing,
      title: "Auswertungen",
      description: "Abrechnungen nach Monat, Leistung und Patient",
      span: "lg:col-span-2",
    },
    {
      href: "/previous-imports",
      icon: History,
      title: "Importierte Dateien",
      description: "Bereits importierte Abrechnungsdateien erneut importieren",
      span: "lg:col-span-3",
      stat: importsQuery.data
        ? `${countFormat.format(importsQuery.data.length)} ${importsQuery.data.length === 1 ? "Datei" : "Dateien"}`
        : undefined,
    },
    {
      href: "/rechnungsverwaltung",
      icon: ReceiptText,
      title: "Rechnungsverwaltung",
      description: "Rechnungsdetails bearbeiten und PDFs erstellen",
      span: "lg:col-span-3",
      // Pending private invoices belong here, not on "Import" (they are invoices, not files).
      stat: openPending !== undefined ? `${countFormat.format(openPending)} offen` : undefined,
    },
  ];

  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-6">
      {items.map((item) => (
        <DashboardCard key={item.href} {...item} className={item.span} />
      ))}
    </div>
  );
}
