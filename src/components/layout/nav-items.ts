import {
  House,
  Upload,
  ShieldCheck,
  FileText,
  ReceiptText,
  Users,
  History,
  ChartNoAxesColumnIncreasing,
  type LucideIcon,
} from "lucide-react";

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  /** Count badge source (components.md §6). */
  badge?: "rzhOpen";
}

export interface NavGroup {
  label?: string;
  items: NavItem[];
}

// Labels and groups: glossary-de.md §3.
export const NAV_GROUPS: NavGroup[] = [
  { items: [{ href: "/dashboard", label: "Übersicht", icon: House }] },
  {
    label: "Abrechnung",
    items: [
      { href: "/abrechnungen", label: "Import", icon: Upload },
      { href: "/rzh-abgleich", label: "RZH-Abgleich", icon: ShieldCheck, badge: "rzhOpen" },
      { href: "/abrechnungen/generieren", label: "Rechnungen ausstellen", icon: FileText },
      { href: "/rechnungsverwaltung", label: "Rechnungsverwaltung", icon: ReceiptText },
    ],
  },
  {
    label: "Daten",
    items: [
      { href: "/patients", label: "Patienten", icon: Users },
      { href: "/previous-imports", label: "Importierte Dateien", icon: History },
      { href: "/analytics", label: "Auswertungen", icon: ChartNoAxesColumnIncreasing },
    ],
  },
];

const ALL_HREFS = NAV_GROUPS.flatMap((group) => group.items.map((item) => item.href));

/**
 * Active when the path is the item's route or below it, unless a more
 * specific item matches ("/abrechnungen/generieren" is not "Import").
 */
export function isNavItemActive(pathname: string, href: string): boolean {
  const matches = (candidate: string) => pathname === candidate || pathname.startsWith(`${candidate}/`);
  if (!matches(href)) return false;
  return !ALL_HREFS.some((other) => other !== href && other.startsWith(`${href}/`) && matches(other));
}
