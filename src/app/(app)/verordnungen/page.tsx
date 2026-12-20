"use client";

import { Suspense, useDeferredValue, useMemo, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { ClipboardList, Filter, Search, SearchX, TriangleAlert, X } from "lucide-react";

import { listVerordnungenAPI, type VerordnungLine, type VerordnungStatus } from "@/lib/api";
import {
  STATUS_FILTERS,
  VERORDNUNG_STATUS,
  countByStatus,
  matchesName,
  slugFromStatus,
  sortLines,
  statusFromSlug,
} from "@/lib/verordnungen";
import { cn } from "@/lib/utils";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group";
import { PageHeader } from "@/components/ui/page-header";
import { TableSkeleton } from "@/components/ui/table-skeleton";
import { VerlaufDialog } from "@/components/verordnungen/verlauf-dialog";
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

/** Name search (§9.12). Client-side only: a name never goes into the URL (it would reach logs). */
function NameSearch({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return (
    <InputGroup className="bg-surface sm:max-w-sm">
      <InputGroupAddon>
        <Search className="size-4 text-text-muted" strokeWidth={1.75} aria-hidden="true" />
      </InputGroupAddon>
      <InputGroupInput
        type="search"
        inputMode="search"
        autoComplete="off"
        maxLength={100}
        placeholder="Name suchen"
        aria-label="Verordnungen nach Name durchsuchen"
        className="[&::-webkit-search-cancel-button]:appearance-none"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Escape" && value) {
            event.preventDefault();
            onChange("");
          }
        }}
      />
      {value && (
        <InputGroupAddon align="inline-end">
          <InputGroupButton size="icon-xs" aria-label="Suche leeren" onClick={() => onChange("")}>
            <X strokeWidth={1.75} aria-hidden="true" />
          </InputGroupButton>
        </InputGroupAddon>
      )}
    </InputGroup>
  );
}

/**
 * Verordnungen (spec verordnungen-whatsapp-agent.md §9.12): the current
 * Verordnung of each patient and Leistung, read-only. Läuft bald ab and
 * Abgelaufen come first; the patient name opens the Verlauf. Corrections
 * happen in the WhatsApp chat. No intro text (Michael, 18 Dec 2026).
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
  const [search, setSearch] = useState("");
  const query = useDeferredValue(search);
  // The line whose Verlauf is open; kept while the dialog fades out.
  const [verlauf, setVerlauf] = useState<VerordnungLine | null>(null);
  const [verlaufOpen, setVerlaufOpen] = useState(false);

  const lines = useMemo(() => (data ? sortLines(data.items ?? []) : []), [data]);
  const found = useMemo(() => lines.filter((line) => matchesName(line.patient_name, query)), [lines, query]);
  // Chip counts follow the search, so they always add up to what "Alle" shows.
  const counts = useMemo(() => (data ? countByStatus(found) : null), [data, found]);
  const shown = selected ? found.filter((line) => line.status === selected) : found;
  const searching = query.trim() !== "";

  const openVerlauf = (line: VerordnungLine) => {
    setVerlauf(line);
    setVerlaufOpen(true);
  };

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
        {!error && (data ? lines.length > 0 : true) && (
          <div className="flex flex-col gap-3">
            <NameSearch value={search} onChange={setSearch} />
            <StatusChips selected={selected} counts={counts} total={data ? found.length : null} onSelect={select} />
          </div>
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
                  { label: "Patient", bar: "w-32" },
                  { label: "Leistung", bar: "w-24" },
                  { label: "Häufigkeit", bar: "w-20" },
                  { label: "Gültig", bar: "w-40" },
                  { label: "Status", bar: "w-24" },
                  { label: "Arzt", bar: "w-28" },
                  { label: "Krankenkasse", bar: "w-24" },
                  { label: "Foto", bar: "w-12", align: "right" },
                ]}
              />
            </CardContent>
          </Card>
        ) : lines.length === 0 ? (
          <EmptyState icon={ClipboardList} title="Noch keine Verordnungen erfasst." />
        ) : shown.length === 0 ? (
          <EmptyState
            icon={searching ? SearchX : Filter}
            title={
              searching
                ? `Keine Verordnungen zu „${query.trim()}“${selected ? ` mit Status „${VERORDNUNG_STATUS[selected].label}“` : ""}.`
                : `Keine Verordnungen mit Status „${selected ? VERORDNUNG_STATUS[selected].label : ""}“.`
            }
            action={
              <Button
                variant="outline"
                onClick={() => {
                  setSearch("");
                  select(null);
                }}
              >
                {searching ? "Filter zurücksetzen" : "Alle anzeigen"}
              </Button>
            }
          />
        ) : (
          <Card className="gap-0 py-0">
            <CardContent>
              <VerordnungenTable lines={shown} onOpen={openVerlauf} />
            </CardContent>
          </Card>
        )}
      </div>

      <VerlaufDialog line={verlauf} open={verlaufOpen} onOpenChange={setVerlaufOpen} />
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
