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
  /** Tab name, for the CSV file name. */
  topic: string;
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
  topic,
  patients,
  emptyOverviewMessage,
  noPatientMessage = "Wählen Sie einen Patienten, um seine Abrechnungen zu sehen.",
  noDataMessage = "Für diesen Patienten liegen keine Daten vor.",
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
    <div className="flex min-h-[500px] flex-col gap-4 md:flex-row md:gap-0">
      <div className="md:min-w-[160px] md:border-r md:pr-2">
        <Tabs value={subTab} onValueChange={setSubTab} orientation="vertical">
          <TabsList className="flex h-auto flex-row items-stretch bg-transparent p-0 md:flex-col" aria-label="Ansicht wählen">
            {/* W2: not a second "Übersicht" next to the app's Übersicht. */}
            <TabsTrigger value="overview" className="justify-start">
              Jahresüberblick
            </TabsTrigger>
            <TabsTrigger value="search" className="justify-start">
              Je Patient
            </TabsTrigger>
          </TabsList>
        </Tabs>
      </div>
      <div className="min-w-0 flex-1 md:pl-6">
        {subTab === "overview" ? (
          <OverviewPanel
            domain={domain}
            topic={topic}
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
