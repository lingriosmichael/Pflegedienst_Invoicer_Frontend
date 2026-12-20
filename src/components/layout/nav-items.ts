import {
  House,
  CalendarCheck,
  ShieldCheck,
  ReceiptText,
  Users,
  History,
  ChartNoAxesColumnIncreasing,
  ClipboardList,
  type LucideIcon,
} from "lucide-react";

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  /** Count pill source, from GET /dashboard/summary for the default month. */
  badge?: "rzhOpen";
}

export interface NavGroup {
  label?: string;
  items: NavItem[];
}

// Labels: glossary-de.md §3. Grouping as in Michael's mockup (16 Dec 2026):
// Übersicht and Auswertungen on top, then "Abrechnung" and "Daten".
export const NAV_GROUPS: NavGroup[] = [
  {
    items: [
      { href: "/dashboard", label: "Übersicht", icon: House },
      { href: "/analytics", label: "Auswertungen", icon: ChartNoAxesColumnIncreasing },
    ],
  },
  {
    label: "Abrechnung",
    items: [
      // Spec D1: Monat abschließen · RZH-Abgleich · Rechnungen. "Import" and
      // "Rechnungen ausstellen" are steps of "Monat abschließen"; "Rechnungen"
      // is the invoice list (Feature 2; /rechnungsverwaltung redirects there).
      { href: "/monatsabschluss", label: "Monat abschließen", icon: CalendarCheck },
      { href: "/rzh-abgleich", label: "RZH-Abgleich", icon: ShieldCheck, badge: "rzhOpen" },
      { href: "/rechnungen", label: "Rechnungen", icon: ReceiptText },
    ],
  },
  {
    label: "Daten",
    items: [
      { href: "/patients", label: "Patienten", icon: Users },
      // Verordnungen spec §9.12: next to Patienten.
      { href: "/verordnungen", label: "Verordnungen", icon: ClipboardList },
      { href: "/previous-imports", label: "Importierte Dateien", icon: History },
    ],
  },
];

const ALL_HREFS = NAV_GROUPS.flatMap((group) => group.items.map((item) => item.href));

/**
 * Active when the path is the item's route or below it, unless a more
 * specific item matches (a nested route that is its own item).
 */
export function isNavItemActive(pathname: string, href: string): boolean {
  const matches = (candidate: string) => pathname === candidate || pathname.startsWith(`${candidate}/`);
  if (!matches(href)) return false;
  return !ALL_HREFS.some((other) => other !== href && other.startsWith(`${href}/`) && matches(other));
}
