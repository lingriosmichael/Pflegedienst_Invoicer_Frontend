import Link from "next/link";
import { MapPinOff } from "lucide-react";

import { buttonVariants } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";

/** German 404 content inside the app frame (audit X1). */
export function AppNotFound() {
  return (
    <div className="flex flex-col gap-8">
      <PageHeader title="Seite nicht gefunden" />
      <EmptyState
        icon={MapPinOff}
        title="Diese Seite gibt es nicht."
        description="Vielleicht ist der Link veraltet oder die Adresse wurde falsch eingegeben. Über das Menü links finden Sie alle Bereiche der App."
        action={
          <Link href="/dashboard" className={buttonVariants()}>
            Zur Übersicht
          </Link>
        }
      />
    </div>
  );
}
