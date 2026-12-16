"use client";

import { useEffect } from "react";
import { CircleAlert } from "lucide-react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";

/**
 * Last-resort boundary for the staff pages: an unexpected render error shows
 * a German message inside the app shell (sidebar stays usable) instead of a
 * blank page. Logs only the error name, never record contents.
 */
export default function AppError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error("Seitenfehler", error.name, error.digest ?? "");
  }, [error]);

  return (
    <div className="flex flex-col gap-8">
      <Alert variant="destructive" role="alert">
        <CircleAlert aria-hidden="true" />
        <AlertTitle>Diese Seite konnte nicht angezeigt werden.</AlertTitle>
        <AlertDescription>
          <p className="mb-3!">
            Bitte versuchen Sie es erneut. Ihre Daten sind davon nicht betroffen. Wenn es wieder passiert, wenden Sie
            sich an die Systembetreuung.
          </p>
          <Button variant="outline" className="text-text-primary" onClick={reset}>
            Erneut versuchen
          </Button>
        </AlertDescription>
      </Alert>
    </div>
  );
}
