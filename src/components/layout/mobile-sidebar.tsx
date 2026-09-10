"use client";

import { useEffect, useRef } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { HeartPulse, X } from "lucide-react";

import { APP_TITLE } from "@/lib/config";
import { NavList } from "./nav-list";
import { SidebarProfile } from "./sidebar-profile";

export function MobileSidebar({ open, onClose }: { open: boolean; onClose: () => void }) {
  const panelRef = useRef<HTMLDivElement>(null);
  const reduceMotion = useReducedMotion();

  useEffect(() => {
    if (!open) return;
    panelRef.current?.focus();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKeyDown);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = "";
    };
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <motion.button
            type="button"
            aria-label="Navigation schließen"
            className="absolute inset-0 bg-black/50"
            onClick={onClose}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: reduceMotion ? 0 : 0.18 }}
          />
          <motion.div
            ref={panelRef}
            role="dialog"
            aria-modal="true"
            aria-label="Hauptnavigation"
            tabIndex={-1}
            className="absolute inset-y-0 left-0 flex w-[260px] max-w-[80vw] flex-col border-r border-sidebar-border bg-sidebar outline-none"
            initial={{ x: reduceMotion ? 0 : "-100%" }}
            animate={{ x: 0 }}
            exit={{ x: reduceMotion ? 0 : "-100%" }}
            transition={{ duration: reduceMotion ? 0 : 0.22, ease: "easeOut" }}
          >
            <div className="flex h-16 items-center gap-2 px-4">
              <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary-soft text-primary">
                <HeartPulse className="size-[18px]" strokeWidth={2} />
              </span>
              <span className="truncate text-[15px] font-semibold text-foreground">{APP_TITLE}</span>
              <button
                type="button"
                onClick={onClose}
                aria-label="Navigation schließen"
                className="ml-auto flex size-8 items-center justify-center rounded-lg text-text-muted hover:bg-surface-hover hover:text-foreground"
              >
                <X className="size-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto px-3 py-2">
              <NavList onNavigate={onClose} />
            </div>
            <div className="px-3 pb-4">
              <SidebarProfile />
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
