"use client";

import { useState, ReactNode } from "react";
import { MutationCache, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AuthProvider } from "@/lib/auth-context";

export function Providers({ children }: { children: ReactNode }) {
  const [queryClient] = useState(
    () => {
      const client: QueryClient = new QueryClient({
        // Any change (import, prepare, issue, RZH decision, status) can move the
        // month overview and the sidebar pills: refresh them (dashboard.md §6.5).
        mutationCache: new MutationCache({
          // Fire and forget: returning the promise would make every mutation
          // wait for the summary refetch (TanStack v5 awaits onSettled).
          onSettled: () => {
            void client.invalidateQueries({ queryKey: ["dashboard-summary"] });
          },
        }),
        defaultOptions: {
          queries: {
            retry: 1,
            refetchOnWindowFocus: false,
            staleTime: 30_000,
          },
        },
      });
      return client;
    }
  );

  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <TooltipProvider>
          {children}
          <Toaster />
        </TooltipProvider>
      </AuthProvider>
    </QueryClientProvider>
  );
}
