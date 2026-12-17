"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { getAnalyticsPatientsAPI } from "@/lib/api";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { PageHeader } from "@/components/ui/page-header";
import { BillingSummaryPanel } from "./billing-summary-panel";
import { DomainTabContent } from "./domain-tab-content";
import { LeistungscodePanel } from "./leistungscode-panel";

const TABS = [
  { value: "billing-summary", label: "Alle Leistungsarten" },
  { value: "sgbxi", label: "SGB\u00a0XI und Entlastungsleistung" },
  { value: "sgbxi-leistungscodes", label: "SGB-XI-Leistungscodes" },
  { value: "sgbv", label: "SGB\u00a0V" },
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
    <div className="flex flex-col gap-8">
      <PageHeader title="Auswertungen" description="Abgerechnete Beträge und Leistungen nach Monat, Leistungsart und Patient." />

      <div className="flex flex-col gap-6">
      <Tabs value={tab} onValueChange={setTab}>
        {/* W1: the tabs wrap onto a second line instead of cutting the last one off. */}
        <TabsList variant="pill" className="w-full flex-wrap justify-start overflow-visible group-data-horizontal/tabs:h-auto" aria-label="Auswertung wählen">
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
            topic="SGB XI und Entlastungsleistung"
            patients={patients || []}
            emptyOverviewMessage="Noch keine Daten zu SGB XI und Entlastungsleistung vorhanden."
            isSgbxi
          />
        )}
        {tab === "sgbxi-leistungscodes" && <LeistungscodePanel />}
        {tab === "sgbv" && (
          <DomainTabContent
            domain="sgbv"
            topic="SGB V"
            patients={patients || []}
            emptyOverviewMessage="Noch keine Daten zu SGB V vorhanden."
            noDataMessage="Für diesen Patienten liegen keine Daten zu SGB V vor."
          />
        )}
        {tab === "verhinderungspflege" && (
          <DomainTabContent
            domain="verhinderungspflege"
            topic="Verhinderungspflege"
            patients={patients || []}
            emptyOverviewMessage="Noch keine Daten zur Verhinderungspflege vorhanden."
            noDataMessage="Für diesen Patienten liegen keine Daten zur Verhinderungspflege vor."
          />
        )}
        {tab === "consultations" && (
          <DomainTabContent
            domain="consultations"
            topic="Beratungsbesuche"
            patients={patients || []}
            emptyOverviewMessage="Noch keine Daten zu Beratungsbesuchen vorhanden."
            noDataMessage="Für diesen Patienten liegen keine Daten zu Beratungsbesuchen vor."
          />
        )}
        {tab === "ausbildungspauschale" && (
          <DomainTabContent
            domain="ausbildungspauschale"
            topic="Ausbildungspauschale"
            patients={patients || []}
            emptyOverviewMessage="Noch keine Daten zur Ausbildungspauschale vorhanden."
            noPatientMessage="Wählen Sie einen Patienten, um seine Ausbildungsdaten zu sehen."
            noDataMessage="Für diesen Patienten liegen keine Daten zur Ausbildungspauschale vor."
            countLabel="Anzahl Positionen"
            showRunningTotal
          />
        )}
      </div>
      </div>
    </div>
  );
}
