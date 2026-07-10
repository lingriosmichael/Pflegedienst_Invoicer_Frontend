import Link from "next/link";
import { FileText, Users, BarChart3, History, Receipt, LucideIcon } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";

interface MenuItem {
  href: string;
  icon: LucideIcon;
  title: string;
  description: string;
}

const items: MenuItem[] = [
  {
    href: "/abrechnungen",
    icon: FileText,
    title: "Privatrechnungen (KI)",
    description: "Automatische Generierung von Privatrechnungen",
  },
  {
    href: "/patients",
    icon: Users,
    title: "Patienten",
    description: "Patientendaten hinzufügen und bearbeiten",
  },
  {
    href: "/analytics",
    icon: BarChart3,
    title: "Analytics",
    description: "Daten-Analyse und Reports",
  },
  {
    href: "/previous-imports",
    icon: History,
    title: "Zuvor importierte Dateien",
    description: "Bereits importierte Abrechnungsdateien erneut importieren",
  },
  {
    href: "/rechnungsverwaltung",
    icon: Receipt,
    title: "Rechnungsverwaltung",
    description: "Rechnungsdetails bearbeiten und PDFs generieren",
  },
];

export default function HomePage() {
  return (
    <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
      {items.map(({ href, icon: Icon, title, description }) => (
        <Link key={href} href={href} className="group">
          <Card className="h-full transition-all duration-200 group-hover:-translate-y-1 group-hover:shadow-lg">
            <CardContent className="flex flex-col items-center gap-3 py-8 text-center">
              <Icon className="h-12 w-12 text-primary" strokeWidth={1.5} />
              <h2 className="text-lg font-semibold">{title}</h2>
              <p className="text-sm text-muted-foreground">{description}</p>
            </CardContent>
          </Card>
        </Link>
      ))}
    </div>
  );
}
