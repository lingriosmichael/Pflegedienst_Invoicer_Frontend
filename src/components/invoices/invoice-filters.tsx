"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Search, SlidersHorizontal, X } from "lucide-react";

import type { InvoiceListTotals } from "@/lib/api";
import { closingMonthOptions } from "@/lib/billing-month";
import {
  ALL_MONTHS,
  ART_FILTERS,
  ART_LABELS,
  STATUS_CHIPS,
  chipCount,
  type ArtFilter,
  type InvoiceFilters,
  type StatusSlug,
} from "@/lib/invoice-list";
import { NARROW_QUERY, useMediaQuery } from "@/lib/use-media-query";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Checkbox } from "@/components/ui/checkbox";
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group";
import { MonthSwitcher } from "@/components/ui/month-switcher";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

const countFormat = new Intl.NumberFormat("de-DE");
const ALL_ARTS = "alle";

/** Abrechnungsmonat: the last 24 months up to last month, plus "Alle Monate" (spec Feature 2, flow 2). */
function MonthSelect({ month, onChange }: { month: string; onChange: (month: string) => void }) {
  const labelId = useId();
  return (
    <div className="flex flex-col gap-1.5">
      <span id={labelId} className="text-label font-medium text-text-primary">
        Abrechnungsmonat
      </span>
      {/* G5: the same switcher as on the Übersicht and Monat abschließen. */}
      <MonthSwitcher
        month={month}
        options={closingMonthOptions(new Date(), 24)}
        allOption={{ value: ALL_MONTHS, label: "Alle Monate" }}
        onChange={onChange}
        className="min-w-56"
      />
    </div>
  );
}

function ArtSelect({ art, onChange }: { art: ArtFilter | null; onChange: (art: ArtFilter | null) => void }) {
  const labelId = useId();
  const items: Record<string, string> = {
    [ALL_ARTS]: "Alle Arten",
    ...Object.fromEntries(ART_FILTERS.map((a) => [a, ART_LABELS[a]])),
  };
  return (
    <div className="flex flex-col gap-1.5">
      <span id={labelId} className="text-label font-medium text-text-primary">
        Art
      </span>
      <Select
        items={items}
        value={art ?? ALL_ARTS}
        onValueChange={(value) => onChange(value && value !== ALL_ARTS ? (value as ArtFilter) : null)}
      >
        <SelectTrigger aria-labelledby={labelId} className="h-10 min-w-44 bg-surface text-text-primary">
          <SelectValue />
        </SelectTrigger>
        <SelectContent alignItemWithTrigger={false} align="start" className="min-w-48">
          {Object.entries(items).map(([value, label]) => (
            <SelectItem key={value} value={value} className="py-1.5 pr-8 pl-2 text-table">
              {label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

/**
 * One search for name or invoice number. Writes to the URL 300 ms after the
 * last key (Enter at once) and follows the URL when it changes elsewhere
 * ("Filter zurücksetzen").
 */
function SearchField({ value, onSearch }: { value: string; onSearch: (q: string) => void }) {
  const labelId = useId();
  const hintId = useId();
  const [text, setText] = useState(value);
  // What this field last wrote; a URL value that differs came from elsewhere.
  const [sent, setSent] = useState(value);
  const [seen, setSeen] = useState(value);
  if (value !== seen) {
    setSeen(value);
    if (value.trim() !== sent.trim()) {
      setText(value);
      setSent(value);
    }
  }
  const onSearchRef = useRef(onSearch);

  useEffect(() => {
    onSearchRef.current = onSearch;
  }, [onSearch]);

  useEffect(() => {
    if (text.trim() === sent.trim()) return;
    const timer = window.setTimeout(() => {
      setSent(text);
      onSearchRef.current(text);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [text, sent]);

  const submit = (next: string) => {
    setSent(next);
    onSearchRef.current(next);
  };

  return (
    <div className="flex min-w-64 flex-1 flex-col gap-1.5 sm:max-w-sm">
      <label id={labelId} htmlFor={`${labelId}-input`} className="text-label font-medium text-text-primary">
        Suche
      </label>
      <InputGroup className="bg-surface">
        <InputGroupAddon>
          <Search className="size-4 text-text-muted" strokeWidth={1.75} aria-hidden="true" />
        </InputGroupAddon>
        <InputGroupInput
          id={`${labelId}-input`}
          type="search"
          inputMode="search"
          autoComplete="off"
          maxLength={100}
          placeholder="Name oder Rechnungsnummer"
          aria-describedby={hintId}
          // m15: one clear button (ours), not the browser's own as well.
          className="[&::-webkit-search-cancel-button]:appearance-none"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") submit(text);
            if (e.key === "Escape" && text) {
              e.preventDefault();
              setText("");
              submit("");
            }
          }}
        />
        {text && (
          <InputGroupAddon align="inline-end">
            <InputGroupButton
              size="icon-xs"
              aria-label="Suche leeren"
              onClick={() => {
                setText("");
                submit("");
              }}
            >
              <X strokeWidth={1.75} aria-hidden="true" />
            </InputGroupButton>
          </InputGroupAddon>
        )}
      </InputGroup>
      {/* V4: the search rule as helper text under the field (fe10 N6: it stays visible). */}
      <span id={hintId} className="text-caption text-text-secondary">
        Nur Ziffern: Rechnungsnummer in allen Monaten
      </span>
    </div>
  );
}

/** Status chips with counts (glossary §5.1 labels); one at a time, "Alle" clears it. */
function StatusChips({
  selected,
  totals,
  onSelect,
  numberSearch,
}: {
  selected: StatusSlug | null;
  totals: InvoiceListTotals | undefined;
  onSelect: (slug: StatusSlug | null) => void;
  /** m11: a number search ignores the status, so "Alle" shows as pressed meanwhile. */
  numberSearch: boolean;
}) {
  const all: { slug: StatusSlug | null; label: string; danger?: boolean }[] = [
    { slug: null, label: "Alle" },
    ...STATUS_CHIPS.map((chip) => ({ slug: chip.slug, label: chip.label, danger: chip.slug === "fehlgeschlagen" })),
  ];
  // V3: chips with 0 are hidden, except "Alle", the active one and "Bezahlt" (the Bezahlt
  // bits stay as they are, Michael 17 Dec 2026); a count still loading stays.
  const chips = all.filter(
    (chip) => chip.slug === null || chip.slug === "bezahlt" || chip.slug === selected || chipCount(totals, chip.slug) !== 0
  );
  return (
    // V3: one row that scrolls sideways on a phone, wrapping from sm.
    <div
      className="-mx-4 flex gap-1.5 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 sm:pb-0"
      role="group"
      aria-label="Status"
    >
      {chips.map((chip) => {
        const active = numberSearch ? chip.slug === null : selected === chip.slug;
        const count = chipCount(totals, chip.slug);
        const alarm = chip.danger && !!count;
        return (
          <button
            key={chip.slug ?? "alle"}
            type="button"
            aria-pressed={active}
            // m9: a name with the count, not the bare thin space while the count loads.
            aria-label={count === null ? chip.label : `${chip.label}, ${countFormat.format(count)}`}
            onClick={() => onSelect(chip.slug)}
            className={cn(
              "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-3 text-label font-medium whitespace-nowrap transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background",
              active
                ? alarm
                  ? "border-red/30 bg-red-soft text-danger-foreground"
                  : "border-primary-border bg-primary-soft text-primary"
                : "border-border-default bg-surface text-text-secondary hover:border-border-strong hover:text-foreground"
            )}
          >
            {chip.label}
            <span
              className={cn(
                "min-w-4 text-center tabular-nums",
                active ? "opacity-80" : alarm ? "font-semibold text-danger-foreground" : "text-text-muted"
              )}
            >
              {count === null ? "\u2009" : countFormat.format(count)}
            </span>
          </button>
        );
      })}
    </div>
  );
}

function OnlyInvoices({ checked, onChange }: { checked: boolean; onChange: (checked: boolean) => void }) {
  const id = useId();
  return (
    <div className="flex h-8 shrink-0 items-center gap-2">
      <Checkbox
        id={id}
        // m9: the checkbox is a span; the label's htmlFor does not name it.
        aria-labelledby={`${id}-label`}
        checked={checked}
        onCheckedChange={(value) => onChange(value === true)}
      />
      <label id={`${id}-label`} htmlFor={id} className="cursor-pointer text-label font-medium text-text-primary">
        Nur Rechnungen
      </label>
    </div>
  );
}

function PatientChip({ name, onRemove }: { name: string | null; onRemove: () => void }) {
  return (
    <span className="inline-flex h-8 shrink-0 items-center gap-1 rounded-full border border-primary-border bg-primary-soft pr-1 pl-3 text-label font-medium text-primary">
      Patient: {name ?? "…"}
      <button
        type="button"
        onClick={onRemove}
        aria-label="Patientenfilter entfernen"
        className="inline-flex size-6 items-center justify-center rounded-full hover:bg-primary/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
      >
        <X className="size-3.5" strokeWidth={1.75} aria-hidden="true" />
      </button>
    </span>
  );
}

/** Filters set besides the month and the status chip (V7: "Filter (n)"). */
function sheetFilterCount(filters: InvoiceFilters): number {
  return [filters.art, filters.q.trim(), !filters.onlyInvoices].filter(Boolean).length;
}

export function InvoiceFilterBar({
  filters,
  totals,
  patientName,
  onChange,
  numberSearch = false,
}: {
  filters: InvoiceFilters;
  totals: InvoiceListTotals | undefined;
  /** Name for the patient chip; null while unknown. */
  patientName: string | null;
  onChange: (patch: Partial<InvoiceFilters>) => void;
  /** The list shows a number search (status chip ignored). */
  numberSearch?: boolean;
}) {
  const narrow = useMediaQuery(NARROW_QUERY);
  const [sheetOpen, setSheetOpen] = useState(false);
  const count = sheetFilterCount(filters);

  const chipsRow = (
    <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-4">
      <StatusChips
        selected={filters.status}
        totals={totals}
        onSelect={(status) => onChange({ status })}
        numberSearch={numberSearch}
      />
      {filters.patientId && <PatientChip name={patientName} onRemove={() => onChange({ patientId: null })} />}
      {/* V4: the checkbox sits in line with the chips. */}
      {!narrow && <OnlyInvoices checked={filters.onlyInvoices} onChange={(onlyInvoices) => onChange({ onlyInvoices })} />}
    </div>
  );

  if (narrow) {
    // V7: below sm the month stays visible; Art, Suche and "Nur Rechnungen" sit behind one button.
    return (
      <section aria-label="Filter" className="flex flex-col gap-3">
        <div className="flex items-center gap-2">
          <MonthSwitcher
            month={filters.month}
            options={closingMonthOptions(new Date(), 24)}
            allOption={{ value: ALL_MONTHS, label: "Alle Monate" }}
            onChange={(month) => onChange({ month })}
            className="min-w-0 flex-1"
          />
          <Button variant="outline" onClick={() => setSheetOpen(true)} aria-haspopup="dialog">
            <SlidersHorizontal strokeWidth={1.75} aria-hidden="true" />
            Filter{count > 0 ? ` (${count})` : ""}
          </Button>
        </div>
        {chipsRow}
        <Dialog open={sheetOpen} onOpenChange={setSheetOpen}>
          <DialogContent className="top-auto bottom-0 max-w-full translate-y-0 rounded-b-none sm:max-w-full">
            <DialogHeader>
              <DialogTitle>Filter</DialogTitle>
            </DialogHeader>
            <div className="flex flex-col gap-4">
              <ArtSelect art={filters.art} onChange={(art) => onChange({ art })} />
              <SearchField value={filters.q} onSearch={(q) => onChange({ q })} />
              <OnlyInvoices checked={filters.onlyInvoices} onChange={(onlyInvoices) => onChange({ onlyInvoices })} />
            </div>
            <DialogFooter>
              <Button onClick={() => setSheetOpen(false)}>Fertig</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </section>
    );
  }

  return (
    <section aria-label="Filter" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-start gap-x-3 gap-y-4">
        <MonthSelect month={filters.month} onChange={(month) => onChange({ month })} />
        <ArtSelect art={filters.art} onChange={(art) => onChange({ art })} />
        <SearchField value={filters.q} onSearch={(q) => onChange({ q })} />
      </div>
      {chipsRow}
    </section>
  );
}
