"use client";

import Link from "next/link";
import { Upload } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";

export default function AbrechnungenPage() {
  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        title="Import"
        description="Lesen Sie die monatliche Abrechnungsdatei ein und übernehmen Sie die Leistungen."
        actions={
          <Link href="/abrechnungen/neu/upload" className={buttonVariants()}>
            <Upload strokeWidth={1.75} aria-hidden="true" />
            Neue Abrechnung
          </Link>
        }
      />

      <EmptyState
        icon={Upload}
        title="Hier beginnt die Monatsabrechnung."
        description="Mit „Neue Abrechnung“ wählen Sie den Abrechnungsmonat und laden die Abrechnungsdatei hoch."
      />
    </div>
  );
}
