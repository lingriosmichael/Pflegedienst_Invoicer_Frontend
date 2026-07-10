"use client";

import { useQuery } from "@tanstack/react-query";
import { getAnalyticsPatientsAPI } from "@/lib/api";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useState } from "react";
import { BillingSummaryPanel } from "./billing-summary-panel";
import { DomainTabContent } from "./domain-tab-content";

const TABS = [
  { value: "billing-summary", label: "Abrechnungszusammenfassung" },
  { value: "sgbxi", label: "SBG XI & Entlastungsleistungen" },
  { value: "sgbv", label: "SGB V" },
  { value: "verhinderungspflege", label: "Verhinderungspflege" },
  { value: "consultations", label: "Beratungsbesuche" },
  { value: "ausbildungspauschale", label: "Ausbildungspauschale" },
] as const;

export default function AnalyticsPage() {
  const [tab, setTab] = useState<string>("billing-summary");

  const { data: patients } = useQuery({
    queryKey: ["analytics", "patients"],
    queryFn: () => getAnalyticsPatientsAPI().then((r) => r.patients || []),
  });

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-2xl font-semibold">Analyse-Dashboard</h1>

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList className="flex-wrap">
          {TABS.map((t) => (
            <TabsTrigger key={t.value} value={t.value}>
              {t.label}
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>

      <div className="pt-2">
        {tab === "billing-summary" && <BillingSummaryPanel />}
        {tab === "sgbxi" && (
          <DomainTabContent
            domain="sgbxi"
            patients={patients || []}
            emptyOverviewMessage="Keine SGB XI & Entlastungsdaten verfügbar"
            isSgbxi
          />
        )}
        {tab === "sgbv" && (
          <DomainTabContent
            domain="sgbv"
            patients={patients || []}
            emptyOverviewMessage="Keine SGB V-Daten verfügbar"
            noDataMessage="Keine SGB V-Daten für diesen Patienten"
          />
        )}
        {tab === "verhinderungspflege" && (
          <DomainTabContent
            domain="verhinderungspflege"
            patients={patients || []}
            emptyOverviewMessage="Keine Verhinderungspflege-Daten verfügbar"
            noDataMessage="Keine Verhinderungspflege-Daten für diesen Patienten"
          />
        )}
        {tab === "consultations" && (
          <DomainTabContent
            domain="consultations"
            patients={patients || []}
            emptyOverviewMessage="Keine Beratungsbesuche-Daten verfügbar"
            noDataMessage="Keine Beratungsbesuche-Daten für diesen Patienten"
          />
        )}
        {tab === "ausbildungspauschale" && (
          <DomainTabContent
            domain="ausbildungspauschale"
            patients={patients || []}
            emptyOverviewMessage="Keine Ausbildungspauschale-Daten verfügbar"
            noPatientMessage="Wählen Sie einen Patienten aus, um Ausbildungsdaten anzuzeigen"
            noDataMessage="Keine Ausbildungspauschale-Daten für diesen Patienten"
            countLabel="Anzahl Positionen"
            showRunningTotal
          />
        )}
      </div>
    </div>
  );
}
