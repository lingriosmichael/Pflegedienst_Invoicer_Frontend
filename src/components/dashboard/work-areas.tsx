import Link from "next/link";
import {
  ChartNoAxesColumnIncreasing,
  FileText,
  History,
  ReceiptText,
  ShieldCheck,
  Users,
  type LucideIcon,
} from "lucide-react";

const AREAS: { href: string; icon: LucideIcon; title: string; description: string }[] = [
  { href: "/abrechnungen/generieren", icon: FileText, title: "Rechnungen ausstellen", description: "Rechnungsentwürfe anlegen und Rechnungen ausstellen" },
  { href: "/rechnungsverwaltung", icon: ReceiptText, title: "Rechnungsverwaltung", description: "Rechnungen bearbeiten und PDFs erstellen" },
  { href: "/rzh-abgleich", icon: ShieldCheck, title: "RZH-Abgleich", description: "Absetzungen des Rechenzentrums prüfen" },
  { href: "/patients", icon: Users, title: "Patienten", description: "Patientendaten hinzufügen und bearbeiten" },
  { href: "/previous-imports", icon: History, title: "Importierte Dateien", description: "Abrechnungsdateien erneut importieren" },
  { href: "/analytics", icon: ChartNoAxesColumnIncreasing, title: "Auswertungen", description: "Abrechnungen nach Monat, Leistung und Patient" },
];

/** "Arbeitsbereiche": 3-column card grid with soft-mint icon tiles (Michael's mockup). */
export function WorkAreas() {
  return (
    <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {AREAS.map(({ href, icon: Icon, title, description }) => (
        <li key={href}>
          <Link
            href={href}
            className="panel flex h-full items-start gap-3.5 p-5 transition-colors duration-150 hover:border-border-strong hover:bg-surface-subtle/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background motion-reduce:transition-none"
          >
            <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary-soft text-primary">
              <Icon className="size-[18px]" strokeWidth={1.75} aria-hidden="true" />
            </span>
            <span className="flex min-w-0 flex-col gap-0.5 pt-0.5">
              <span className="text-title font-semibold text-text-primary">{title}</span>
              <span className="text-label text-text-secondary">{description}</span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
