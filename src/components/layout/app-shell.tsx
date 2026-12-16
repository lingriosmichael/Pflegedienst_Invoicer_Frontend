"use client";

import { ReactNode, useCallback, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { motion, useReducedMotion } from "framer-motion";
import { Menu } from "lucide-react";

import { APP_TITLE } from "@/lib/config";
import { Sidebar } from "./sidebar";
import { MobileSidebar } from "./mobile-sidebar";

export function AppShell({ children }: { children: ReactNode }) {
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const pathname = usePathname();
  const reduceMotion = useReducedMotion();
  const closeMobileNav = useCallback(() => setMobileNavOpen(false), []);

  return (
    <div className="min-h-screen">
      <a
        href="#inhalt"
        className="sr-only z-[60] rounded-md bg-surface px-4 py-2 text-table font-medium text-primary shadow-md focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-2 focus:ring-offset-background"
      >
        Zum Inhalt springen
      </a>

      <Sidebar />
      <MobileSidebar open={mobileNavOpen} onClose={closeMobileNav} returnFocusRef={menuButtonRef} />

      <div className="flex min-h-screen flex-col lg:pl-62">
        <div className="flex h-14 items-center gap-3 border-b border-border bg-header-background px-4 lg:hidden">
          <button
            ref={menuButtonRef}
            type="button"
            onClick={() => setMobileNavOpen(true)}
            aria-label="Navigation öffnen"
            aria-expanded={mobileNavOpen}
            aria-controls="mobile-navigation"
            className="flex size-11 items-center justify-center rounded-md border border-border text-text-secondary hover:bg-surface-hover hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background"
          >
            <Menu className="size-[18px]" strokeWidth={1.75} aria-hidden="true" />
          </button>
          <span className="truncate text-title font-semibold text-text-primary">{APP_TITLE}</span>
        </div>

        <main
          id="inhalt"
          tabIndex={-1}
          className="w-full flex-1 px-4 py-6 outline-none sm:px-6 lg:px-14 lg:pt-10 lg:pb-12 lg:max-[1400px]:px-10"
        >
          <motion.div
            key={pathname}
            className="mx-auto w-full max-w-6xl"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: reduceMotion ? 0 : 0.18, ease: "easeOut" }}
          >
            {children}
          </motion.div>
        </main>
      </div>
    </div>
  );
}
