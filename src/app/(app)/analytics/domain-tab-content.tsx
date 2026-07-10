"use client";

import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { getAnalyticsOverviewAPI, AnalyticsDomain, AnalyticsPatient } from "@/lib/api";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { getYearsFromData } from "./year-chips";
import { OverviewPanel } from "./overview-panel";
import { SinglePatientPanel } from "./single-patient-panel";
import { SgbxiPatientPanel } from "./sgbxi-patient-panel";

interface DomainTabContentProps {
  domain: AnalyticsDomain;
  patients: AnalyticsPatient[];
  emptyOverviewMessage: string;
  noPatientMessage?: string;
  noDataMessage?: string;
  countLabel?: string;
  showRunningTotal?: boolean;
  isSgbxi?: boolean;
}

export function DomainTabContent({
  domain,
  patients,
  emptyOverviewMessage,
  noPatientMessage = "Wählen Sie einen Patienten aus, um Rechnungsstatistiken anzuzeigen",
  noDataMessage = "Keine Daten für diesen Patienten",
  countLabel,
  showRunningTotal,
  isSgbxi,
}: DomainTabContentProps) {
  const [subTab, setSubTab] = useState("overview");
  const [selectedYear, setSelectedYear] = useState<string | null>(null);

  const { data } = useQuery({
    queryKey: ["analytics", domain, "overview"],
    queryFn: () => getAnalyticsOverviewAPI(domain).then((r) => r.data || []),
  });

  const years = useMemo(() => getYearsFromData(data || []), [data]);
  const effectiveYear = selectedYear ?? years[0] ?? null;

  return (
    <div className="flex min-h-[500px]">
      <div className="min-w-[140px] border-r pr-2">
        <Tabs value={subTab} onValueChange={setSubTab} orientation="vertical">
          <TabsList className="flex h-auto flex-col items-stretch bg-transparent p-0">
            <TabsTrigger value="overview" className="justify-start">
              Übersicht
            </TabsTrigger>
            <TabsTrigger value="search" className="justify-start">
              Patientensuche
            </TabsTrigger>
          </TabsList>
        </Tabs>
      </div>
      <div className="flex-1 pl-6">
        {subTab === "overview" ? (
          <OverviewPanel
            domain={domain}
            emptyMessage={emptyOverviewMessage}
            countLabel={countLabel}
            showRunningTotal={showRunningTotal}
            years={years}
            selectedYear={effectiveYear}
            onSelectYear={setSelectedYear}
          />
        ) : isSgbxi ? (
          <SgbxiPatientPanel
            patients={patients}
            years={years}
            selectedYear={effectiveYear}
            onSelectYear={setSelectedYear}
          />
        ) : (
          <SinglePatientPanel
            domain={domain}
            patients={patients}
            years={years}
            selectedYear={effectiveYear}
            onSelectYear={setSelectedYear}
            noPatientMessage={noPatientMessage}
            noDataMessage={noDataMessage}
            showRunningTotal={showRunningTotal}
          />
        )}
      </div>
    </div>
  );
}
