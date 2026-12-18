"use client";

import { useId } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { CircleHelp } from "lucide-react";

import { cn } from "@/lib/utils";
import { CountBadge } from "@/components/ui/count-badge";
import { NAV_GROUPS, isNavItemActive, type NavItem } from "./nav-items";
import { useNavCounts } from "./use-nav-counts";

const navLinkClass = (active: boolean) =>
  cn(
    "group flex h-10 items-center gap-2.5 rounded-lg px-3 text-table whitespace-nowrap transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-sidebar motion-reduce:transition-none max-lg:h-11",
    active ? "bg-primary-soft font-semibold text-primary-hover" : "text-text-nav hover:bg-surface-hover hover:text-text-primary"
  );

const navIconClass = (active: boolean) =>
  cn("size-4 shrink-0", active ? "text-primary-hover" : "text-text-secondary group-hover:text-text-primary");

/** G14: "Hilfe" in the sidebar footer, above the profile box. */
export function HelpLink({ onNavigate }: { onNavigate?: () => void }) {
  const active = isNavItemActive(usePathname(), "/hilfe");
  return (
    <Link href="/hilfe" onClick={onNavigate} aria-current={active ? "page" : undefined} className={navLinkClass(active)}>
      <CircleHelp className={navIconClass(active)} strokeWidth={1.75} aria-hidden="true" />
      <span className="truncate">Hilfe</span>
    </Link>
  );
}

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
        label: `${item.label}, ${plural(counts.rzhOpen.count, "Absetzung", "Absetzungen")} offen, alle Monate`,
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
                className="mb-2 px-2.5 text-caption font-semibold tracking-[0.06em] text-text-secondary uppercase"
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
                      className={navLinkClass(active)}
                    >
                      <Icon
                        className={navIconClass(active)}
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
