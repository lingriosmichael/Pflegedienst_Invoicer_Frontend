"use client";

import { ReactNode, useState } from "react";
import { usePathname } from "next/navigation";
import { motion, useReducedMotion } from "framer-motion";
import { Menu, HeartPulse } from "lucide-react";

import { APP_TITLE } from "@/lib/config";
import { Sidebar } from "./sidebar";
import { MobileSidebar } from "./mobile-sidebar";

export function AppShell({ children }: { children: ReactNode }) {
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const pathname = usePathname();
  const reduceMotion = useReducedMotion();

  return (
    <div className="min-h-screen">
      <Sidebar />
      <MobileSidebar open={mobileNavOpen} onClose={() => setMobileNavOpen(false)} />

      <div className="flex min-h-screen flex-col lg:pl-[232px]">
        <div className="flex h-14 items-center gap-3 border-b border-border bg-header-background px-4 lg:hidden">
          <button
            type="button"
            onClick={() => setMobileNavOpen(true)}
            aria-label="Navigation öffnen"
            className="flex size-9 items-center justify-center rounded-lg border border-border text-text-secondary hover:bg-surface-hover hover:text-foreground"
          >
            <Menu className="size-[18px]" />
          </button>
          <span className="flex size-7 shrink-0 items-center justify-center rounded-md bg-primary-soft text-primary">
            <HeartPulse className="size-4" strokeWidth={2} />
          </span>
          <span className="truncate text-sm font-semibold text-foreground">{APP_TITLE}</span>
        </div>

        <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-6 sm:px-6 lg:px-9 lg:py-8">
          <motion.div
            key={pathname}
            initial={{ opacity: 0, y: reduceMotion ? 0 : 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: reduceMotion ? 0 : 0.18 }}
          >
            {children}
          </motion.div>
        </main>
      </div>
    </div>
  );
}
