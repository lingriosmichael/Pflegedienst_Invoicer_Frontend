"use client";

import { useAuth } from "@/lib/auth-context";
import { DashboardGrid } from "@/components/dashboard/dashboard-grid";
import { KpiCards } from "@/components/dashboard/kpi-cards";

export default function HomePage() {
  const { username } = useAuth();

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col gap-1.5">
        <h1 className="font-heading text-2xl leading-tight font-bold text-foreground sm:text-[28px]">
          Willkommen zurück{username ? `, ${username}` : ""}
        </h1>
        <p className="text-sm text-text-secondary">Hier ist dein Überblick über die wichtigsten Kennzahlen.</p>
      </div>

      <KpiCards />

      <div className="flex flex-col gap-3.5">
        <h2 className="text-[15px] font-semibold text-foreground">Arbeitsbereiche</h2>
        <DashboardGrid />
      </div>
    </div>
  );
}
