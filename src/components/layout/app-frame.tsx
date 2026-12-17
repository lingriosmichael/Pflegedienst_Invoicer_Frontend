"use client";

import { ReactNode, useEffect } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { AppShell } from "@/components/layout/app-shell";

/**
 * The signed-in app frame: sidebar and header once the session is known, "Wird geladen…" until then,
 * `/login` without a session. Used by `(app)/layout.tsx` and by the catch-all's 404 (`[...missing]`).
 */
export function AppFrame({ children }: { children: ReactNode }) {
  const { status } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (status === "unauthenticated") {
      router.replace("/login");
    }
  }, [status, router]);

  if (status !== "authenticated") {
    return (
      <div
        className="flex min-h-screen flex-1 items-center justify-center gap-2 bg-app-radial text-table text-text-secondary"
        role="status"
      >
        <Loader2 className="size-5 animate-spin motion-reduce:animate-none" aria-hidden="true" />
        Wird geladen…
      </div>
    );
  }

  return <AppShell>{children}</AppShell>;
}
