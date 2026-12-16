import Link from "next/link";
import { ChevronRight, type LucideIcon } from "lucide-react";

import { cn } from "@/lib/utils";

interface DashboardCardProps {
  href: string;
  icon: LucideIcon;
  title: string;
  description: string;
  stat?: string;
  className?: string;
}

// No icon tiles and no hover lift (brand-to-code §5, §7): hover is a tint only.
export function DashboardCard({ href, icon: Icon, title, description, stat, className }: DashboardCardProps) {
  return (
    <Link
      href={href}
      className={cn(
        "group panel flex h-full items-start gap-3 p-5 transition-colors hover:border-border-strong hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background motion-reduce:transition-none",
        className
      )}
    >
      <Icon className="mt-0.5 size-5 shrink-0 text-primary" strokeWidth={1.75} aria-hidden="true" />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className="flex items-baseline justify-between gap-2">
          <h3 className="text-title font-semibold text-text-primary">{title}</h3>
          {stat && <span className="shrink-0 text-label font-medium text-text-secondary tabular-nums">{stat}</span>}
        </div>
        <p className="text-table text-text-secondary">{description}</p>
      </div>
      <ChevronRight
        className="mt-0.5 size-4 shrink-0 text-text-secondary transition-colors group-hover:text-primary"
        strokeWidth={1.75}
        aria-hidden="true"
      />
    </Link>
  );
}
