import type { Metadata } from "next";

import { AppFrame } from "@/components/layout/app-frame";
import { AppNotFound } from "@/components/layout/app-not-found";

export const metadata: Metadata = { title: "Seite nicht gefunden" };

/** The catch-all's 404: the same German page in the same app frame as `(app)/not-found.tsx`. */
export default function MissingNotFound() {
  return (
    <AppFrame>
      <AppNotFound />
    </AppFrame>
  );
}
