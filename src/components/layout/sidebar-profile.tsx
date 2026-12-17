"use client";

import Link from "next/link";
import { ChevronDown, CircleHelp, LogOut } from "lucide-react";

import { useAuth } from "@/lib/auth-context";
import { Avatar } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

export function SidebarProfile() {
  const { displayName, logout } = useAuth();
  // Role accounts such as "admin" have no person's name: show the role only.
  const primary = displayName ?? "Verwaltung";

  return (
    <div>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <button
              type="button"
              aria-label={`${primary}, Benutzermenü`}
              className="flex w-full items-center gap-2.5 rounded-[10px] border border-border-default bg-surface px-2.5 py-2.5 text-left transition-colors duration-150 hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-sidebar motion-reduce:transition-none"
            />
          }
        >
          <Avatar name={primary} className="size-8" />
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="truncate text-table font-semibold text-text-primary">{primary}</span>
            {displayName && <span className="truncate text-caption text-text-secondary">Verwaltung</span>}
          </span>
          <ChevronDown className="size-4 shrink-0 text-text-secondary" strokeWidth={1.75} aria-hidden="true" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" side="top" className="w-52">
          {/* Audit X5: the German guide for the monthly billing, one click away on every page. */}
          <DropdownMenuItem render={<Link href="/hilfe" />}>
            <CircleHelp className="size-4" strokeWidth={1.75} aria-hidden="true" />
            Hilfe
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem onClick={logout}>
            <LogOut className="size-4" strokeWidth={1.75} aria-hidden="true" />
            Abmelden
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
