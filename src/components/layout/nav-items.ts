import {
  House,
  FileText,
  Users,
  ChartNoAxesColumnIncreasing,
  History,
  ShieldCheck,
  ReceiptText,
  type LucideIcon,
} from "lucide-react";

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
}

export const NAV_ITEMS: NavItem[] = [
  { href: "/dashboard", label: "Dashboard", icon: House },
  { href: "/abrechnungen", label: "Privatrechnungen (KI)", icon: FileText },
  { href: "/patients", label: "Patienten", icon: Users },
  { href: "/analytics", label: "Analytics", icon: ChartNoAxesColumnIncreasing },
  { href: "/previous-imports", label: "Zuvor importierte Dateien", icon: History },
  { href: "/rechnungsverwaltung", label: "Rechnungsverwaltung", icon: ReceiptText },
  { href: "/rzh-abgleich", label: "RZH-Abgleich", icon: ShieldCheck },
];

export function isNavItemActive(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}
