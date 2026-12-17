import type { Metadata } from "next";
import Link from "next/link";

import { buttonVariants } from "@/components/ui/button";

export const metadata: Metadata = { title: "Seite nicht gefunden" };

/**
 * Framework fallback (`/_not-found`). Unknown addresses go to the catch-all
 * `[...missing]`, which shows the German 404 in the app frame (audit X1).
 */
export default function NotFound() {
  return (
    <main className="flex min-h-screen flex-1 flex-col items-center justify-center gap-4 px-6 text-center">
      <h1 className="text-page font-semibold text-text-primary">Seite nicht gefunden</h1>
      <p className="max-w-[48ch] text-body text-text-secondary">
        Diese Seite gibt es nicht. Vielleicht ist der Link veraltet oder die Adresse wurde falsch eingegeben.
      </p>
      <Link href="/dashboard" className={buttonVariants()}>
        Zur Übersicht
      </Link>
    </main>
  );
}
