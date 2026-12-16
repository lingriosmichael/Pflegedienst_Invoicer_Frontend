"use client";

import { useId } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { cn } from "@/lib/utils";
import { CountBadge } from "@/components/ui/count-badge";
import { NAV_GROUPS, isNavItemActive, type NavItem } from "./nav-items";
import { useNavCounts } from "./use-nav-counts";

function plural(n: number, one: string, other: string) {
  return `${n} ${n === 1 ? one : other}`;
}

export function NavList({
  onNavigate,
  className,
  firstLinkRef,
}: {
  onNavigate?: () => void;
  className?: string;
  firstLinkRef?: React.Ref<HTMLAnchorElement>;
}) {
  const pathname = usePathname();
  const idPrefix = useId();
  const counts = useNavCounts();

  const badgeFor = (item: NavItem) => {
    if (item.badge === "rzhOpen" && counts.rzhOpen && counts.rzhOpen.count > 0) {
      return {
        count: counts.rzhOpen.count,
        overdue: counts.rzhOpen.overdue,
        label: `${item.label}, ${plural(counts.rzhOpen.count, "Absetzung wartet", "Absetzungen warten")} auf Entscheidung`,
      };
    }
    if (item.badge === "drafts" && counts.drafts && counts.drafts.count > 0) {
      return {
        count: counts.drafts.count,
        overdue: false,
        label: `${item.label}, ${plural(counts.drafts.count, "Rechnungsentwurf", "Rechnungsentwürfe")} bereit`,
      };
    }
    return null;
  };

  return (
    <nav className={cn("flex flex-col", className)} aria-label="Hauptnavigation">
      {NAV_GROUPS.map((group, groupIndex) => {
        const headingId = `${idPrefix}-group-${groupIndex}`;
        return (
          <div key={group.label ?? groupIndex} className={cn(group.label && "mt-5")}>
            {group.label && (
              <h2
                id={headingId}
                className="mb-2 px-2.5 text-eyebrow font-semibold tracking-[0.08em] text-text-secondary uppercase"
              >
                {group.label}
              </h2>
            )}
            <ul className="flex flex-col gap-0.5" aria-labelledby={group.label ? headingId : undefined}>
              {group.items.map((item, itemIndex) => {
                const { href, label, icon: Icon } = item;
                const active = isNavItemActive(pathname, href);
                const badge = badgeFor(item);
                const isFirst = groupIndex === 0 && itemIndex === 0;
                return (
                  <li key={href}>
                    <Link
                      ref={isFirst ? firstLinkRef : undefined}
                      href={href}
                      onClick={onNavigate}
                      aria-current={active ? "page" : undefined}
                      aria-label={badge?.label}
                      className={cn(
                        "group flex h-10 items-center gap-2.5 rounded-lg px-3 text-table whitespace-nowrap transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-sidebar motion-reduce:transition-none max-lg:h-11",
                        active
                          ? "bg-primary-soft font-semibold text-primary-hover"
                          : "text-text-nav hover:bg-surface-hover hover:text-text-primary"
                      )}
                    >
                      <Icon
                        className={cn(
                          "size-4 shrink-0",
                          active ? "text-primary-hover" : "text-text-secondary group-hover:text-text-primary"
                        )}
                        strokeWidth={1.75}
                        aria-hidden="true"
                      />
                      <span className="truncate">{label}</span>
                      {badge && (
                        <CountBadge count={badge.count} overdue={badge.overdue} className={cn("ml-auto", active && !badge.overdue && "bg-surface")} />
                      )}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}
    </nav>
  );
}
