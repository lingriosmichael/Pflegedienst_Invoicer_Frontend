"use client";

import { Suspense, useMemo } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { ClipboardList, Filter, TriangleAlert } from "lucide-react";

import { listVerordnungenAPI, type VerordnungStatus } from "@/lib/api";
import {
  STATUS_FILTERS,
  VERORDNUNG_STATUS,
  countByStatus,
  groupRows,
  slugFromStatus,
  sortRows,
  statusFromSlug,
} from "@/lib/verordnungen";
import { cn } from "@/lib/utils";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { TableSkeleton } from "@/components/ui/table-skeleton";
import { VerordnungenTable } from "@/components/verordnungen/verordnungen-table";

const countFormat = new Intl.NumberFormat("de-DE");

/** Alle · Läuft bald ab · Abgelaufen · Gültig, with counts; the same chips as on Rechnungen. */
function StatusChips({
  selected,
  counts,
  total,
  onSelect,
}: {
  selected: VerordnungStatus | null;
  counts: Record<VerordnungStatus, number> | null;
  total: number | null;
  onSelect: (status: VerordnungStatus | null) => void;
}) {
  const chips: { status: VerordnungStatus | null; label: string; count: number | null }[] = [
    { status: null, label: "Alle", count: total },
    ...STATUS_FILTERS.map(({ status }) => ({ status, label: VERORDNUNG_STATUS[status].label, count: counts?.[status] ?? null })),
  ];
  return (
    // One row that scrolls sideways on a phone, wrapping from sm (as on Rechnungen, V3).
    <div
      className="-mx-4 flex gap-1.5 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 sm:pb-0"
      role="group"
      aria-label="Status"
    >
      {chips.map((chip) => {
        const active = selected === chip.status;
        return (
          <button
            key={chip.status ?? "alle"}
            type="button"
            aria-pressed={active}
            aria-label={chip.count === null ? chip.label : `${chip.label}, ${countFormat.format(chip.count)}`}
            onClick={() => onSelect(chip.status)}
            className={cn(
              "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-3 text-label font-medium whitespace-nowrap transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background",
              active
                ? "border-primary-border bg-primary-soft text-primary"
                : "border-border-default bg-surface text-text-secondary hover:border-border-strong hover:text-foreground"
            )}
          >
            {chip.label}
            <span className={cn("min-w-4 text-center tabular-nums", active ? "opacity-80" : "text-text-muted")}>
              {chip.count === null ? "\u2009" : countFormat.format(chip.count)}
            </span>
          </button>
        );
      })}
    </div>
  );
}

/**
 * Verordnungen (spec verordnungen-whatsapp-agent.md §9.12): the current
 * Verordnung of each patient and Leistung, read-only. Läuft bald ab and
 * Abgelaufen come first. Corrections happen in the WhatsApp chat. No intro
 * text (Michael, 18 Dec 2026).
 */
function VerordnungenContent() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const selected = statusFromSlug(searchParams.get("status"));

  const { data, isPending, error, refetch, isFetching } = useQuery({
    queryKey: ["verordnungen"],
    queryFn: listVerordnungenAPI,
  });

  const rows = useMemo(() => (data ? sortRows(groupRows(data.items ?? [])) : []), [data]);
  const counts = useMemo(() => (data ? countByStatus(rows) : null), [data, rows]);
  const shown = selected ? rows.filter((row) => row.status === selected) : rows;

  const select = (status: VerordnungStatus | null) => {
    const params = new URLSearchParams(searchParams.toString());
    const slug = slugFromStatus(status);
    if (slug) params.set("status", slug);
    else params.delete("status");
    const query = params.toString();
    // replace: Back leaves the page instead of stepping through filters.
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
  };

  return (
    <div className="flex flex-col gap-8">
      <PageHeader title="Verordnungen" />

      <div className="flex flex-col gap-4">
        {!error && (data ? rows.length > 0 : true) && (
          <StatusChips selected={selected} counts={counts} total={data ? rows.length : null} onSelect={select} />
        )}

        {error ? (
          <Alert variant="destructive">
            <TriangleAlert strokeWidth={1.75} aria-hidden="true" />
            <AlertTitle>Verordnungen konnten nicht geladen werden.</AlertTitle>
            <AlertDescription className="flex flex-col items-start gap-3">
              <p>Bitte versuchen Sie es erneut.</p>
              <Button variant="outline" size="sm" className="text-text-primary" onClick={() => refetch()} disabled={isFetching}>
                Erneut versuchen
              </Button>
            </AlertDescription>
          </Alert>
        ) : isPending ? (
          <Card className="gap-0 py-0">
            <CardContent>
              <TableSkeleton
                label="Verordnungen werden geladen"
                flush
                containerClassName="border-y-0"
                columns={[
                  { label: "Patient", bar: "w-36" },
                  { label: "Leistungen", bar: "w-40" },
                  { label: "Zeitraum", bar: "w-44" },
                  { label: "Status", bar: "w-24" },
                  { label: "Foto", bar: "w-12", align: "right" },
                ]}
              />
            </CardContent>
          </Card>
        ) : rows.length === 0 ? (
          <EmptyState icon={ClipboardList} title="Noch keine Verordnungen erfasst." />
        ) : shown.length === 0 ? (
          <EmptyState
            icon={Filter}
            title={`Keine Verordnungen mit Status „${selected ? VERORDNUNG_STATUS[selected].label : ""}“.`}
            action={
              <Button variant="outline" onClick={() => select(null)}>
                Alle anzeigen
              </Button>
            }
          />
        ) : (
          <Card className="gap-0 py-0">
            <CardContent>
              <VerordnungenTable rows={shown} />
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}

export default function VerordnungenPage() {
  // useSearchParams needs a Suspense boundary for the static build.
  return (
    <Suspense fallback={null}>
      <VerordnungenContent />
    </Suspense>
  );
}
