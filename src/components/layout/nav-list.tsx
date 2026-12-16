"use client";

import { useId } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { cn } from "@/lib/utils";
import { CountBadge } from "@/components/ui/count-badge";
import { NAV_GROUPS, isNavItemActive, type NavItem } from "./nav-items";
import { useRzhOpenCount } from "./use-rzh-open-count";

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
  const rzhOpen = useRzhOpenCount();

  const badgeFor = (item: NavItem) => {
    if (item.badge !== "rzhOpen" || !rzhOpen || rzhOpen.count === 0) return null;
    return {
      count: rzhOpen.count,
      overdue: rzhOpen.overdue,
      label: `${item.label}, ${plural(rzhOpen.count, "Absetzung wartet", "Absetzungen warten")} auf Entscheidung`,
    };
  };

  return (
    <nav className={cn("flex flex-col", className)} aria-label="Hauptnavigation">
      {NAV_GROUPS.map((group, groupIndex) => {
        const headingId = `${idPrefix}-group-${groupIndex}`;
        return (
          <div key={group.label ?? groupIndex} className={cn(group.label && "mt-6")}>
            {group.label && (
              <h2
                id={headingId}
                className="mb-2 px-3 text-caption font-semibold tracking-[0.06em] text-text-secondary uppercase"
              >
                {group.label}
              </h2>
            )}
            <ul className="flex flex-col gap-1" aria-labelledby={group.label ? headingId : undefined}>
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
                        "group flex h-10 items-center gap-3 rounded-md px-3 text-table whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-sidebar motion-reduce:transition-none max-lg:h-11",
                        active
                          ? "bg-primary-soft font-semibold text-primary"
                          : "font-medium text-text-secondary hover:bg-surface-hover hover:text-text-primary"
                      )}
                    >
                      <Icon
                        className={cn(
                          "size-[18px] shrink-0",
                          active ? "text-primary" : "text-text-secondary group-hover:text-text-primary"
                        )}
                        strokeWidth={1.75}
                        aria-hidden="true"
                      />
                      <span className="truncate">{label}</span>
                      {badge && <CountBadge count={badge.count} overdue={badge.overdue} className="ml-auto" />}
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
