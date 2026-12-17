import type { Metadata } from "next";
import { notFound } from "next/navigation";

export const metadata: Metadata = { title: "Seite nicht gefunden" };

/**
 * Any address no other route matches (audit X1): HTTP 404 with the German page in the app frame
 * (`./not-found.tsx`), not the framework's English page.
 *
 * Outside `(app)` on purpose: that layout is a client auth gate which renders only "Wird geladen…"
 * on the server, so a `notFound()` below it never runs during SSR and the response went out as 200.
 * Here the server renders this page, `notFound()` fires before anything is streamed, and the status
 * is 404; `not-found.tsx` then draws the app frame on the client as before.
 */
export default function MissingPage() {
  notFound();
}
