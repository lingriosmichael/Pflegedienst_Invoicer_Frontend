import type { Metadata } from "next";
import { notFound } from "next/navigation";

export const metadata: Metadata = { title: "Seite nicht gefunden" };

/**
 * Any address the staff app does not know (audit X1): the German 404 inside
 * the app frame (`(app)/not-found.tsx`), with the sidebar, instead of the
 * framework's English page. Rewrites to the website pages run before this route.
 */
export default function MissingPage() {
  notFound();
}
