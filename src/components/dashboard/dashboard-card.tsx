"use client";

import Link from "next/link";
import { motion, useReducedMotion } from "framer-motion";
import { ArrowRight, type LucideIcon } from "lucide-react";

import { cn } from "@/lib/utils";

export type DashboardAccent = "coral" | "primary" | "blue" | "green" | "amber";

const ACCENT_STYLES: Record<DashboardAccent, { icon: string; iconBg: string }> = {
  coral: { icon: "text-coral", iconBg: "bg-coral-soft" },
  primary: { icon: "text-primary", iconBg: "bg-primary-soft" },
  blue: { icon: "text-blue", iconBg: "bg-blue-soft" },
  green: { icon: "text-green", iconBg: "bg-green-soft" },
  amber: { icon: "text-amber", iconBg: "bg-amber-soft" },
};

interface DashboardCardProps {
  href: string;
  icon: LucideIcon;
  title: string;
  description: string;
  accent: DashboardAccent;
  stat?: string;
  className?: string;
}

export function DashboardCard({ href, icon: Icon, title, description, accent, stat, className }: DashboardCardProps) {
  const styles = ACCENT_STYLES[accent];
  const reduceMotion = useReducedMotion();

  return (
    <motion.div
      whileHover={{ y: reduceMotion ? 0 : -2 }}
      whileTap={{ scale: 0.99 }}
      transition={{ duration: 0.15 }}
      className={className}
    >
      <Link
        href={href}
        className="group flex h-full items-center gap-4 rounded-2xl border border-border-default bg-surface p-4.5 shadow-xs transition-all hover:border-border-strong hover:shadow-sm"
      >
        <span className={cn("flex size-11 shrink-0 items-center justify-center rounded-xl", styles.iconBg)}>
          <Icon className={cn("size-5", styles.icon)} strokeWidth={1.75} />
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="truncate text-[15px] font-semibold text-foreground">{title}</h2>
            {stat && <span className="shrink-0 text-sm font-semibold text-foreground">{stat}</span>}
          </div>
          <p className="truncate text-[13px] text-text-secondary">{description}</p>
        </div>
        <ArrowRight className="size-4 shrink-0 text-text-muted transition-colors group-hover:text-primary" aria-hidden="true" />
      </Link>
    </motion.div>
  );
}
