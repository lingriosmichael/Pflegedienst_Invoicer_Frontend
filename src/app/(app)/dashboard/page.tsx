"use client";

import { DashboardGrid } from "@/components/dashboard/dashboard-grid";
import { KpiCards } from "@/components/dashboard/kpi-cards";
import { PageHeader } from "@/components/ui/page-header";

// Phase 2 keeps today's content; the month-based dashboard (dashboard.md) replaces it in phase 3.
export default function HomePage() {
  return (
    <div className="flex flex-col gap-8">
      <PageHeader title="Übersicht" description="Kennzahlen und Arbeitsbereiche auf einen Blick." />

      <KpiCards />

      <section className="flex flex-col gap-3" aria-labelledby="arbeitsbereiche">
        <h2 id="arbeitsbereiche" className="text-section font-semibold text-text-primary">
          Arbeitsbereiche
        </h2>
        <DashboardGrid />
      </section>
    </div>
  );
}
