"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, LogOut } from "lucide-react";
import { getAnalyticsPatientsAPI } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { BillingSummaryPanel } from "./billing-summary-panel";
import { DomainTabContent } from "./domain-tab-content";
import { LeistungscodePanel } from "./leistungscode-panel";

const TABS = [
  { value: "billing-summary", label: "Abrechnungszusammenfassung" },
  { value: "sgbxi", label: "SBG XI & Entlastungsleistungen" },
  { value: "sgbxi-leistungscodes", label: "SGB XI Leistungscodes" },
  { value: "sgbv", label: "SGB V" },
  { value: "verhinderungspflege", label: "Verhinderungspflege" },
  { value: "consultations", label: "Beratungsbesuche" },
  { value: "ausbildungspauschale", label: "Ausbildungspauschale" },
] as const;

export default function AnalyticsPage() {
  const [tab, setTab] = useState<string>("billing-summary");
  const router = useRouter();
  const { logout } = useAuth();

  const { data: patients } = useQuery({
    queryKey: ["analytics", "patients"],
    queryFn: () => getAnalyticsPatientsAPI().then((r) => r.patients || []),
  });

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Analyse-Dashboard"
        actions={
          <>
            <Button variant="outline" size="sm" onClick={() => router.push("/dashboard")}>
              <ArrowLeft className="h-3.5 w-3.5" />
              Zurück
            </Button>
            <Button variant="outline" size="icon" aria-label="Abmelden" onClick={logout}>
              <LogOut className="h-4 w-4" />
            </Button>
          </>
        }
      />

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList variant="pill" className="w-full justify-start">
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
        {tab === "sgbxi-leistungscodes" && <LeistungscodePanel />}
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
