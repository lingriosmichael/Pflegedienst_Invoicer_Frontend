"use client";

import { ChevronDown, LogOut } from "lucide-react";

import { useAuth } from "@/lib/auth-context";
import { Avatar } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

export function SidebarProfile() {
  const { displayName, username, logout } = useAuth();
  // S2: name on top, role below, initials from the name. Role accounts such as
  // "admin" have no person's name: their login name stands in.
  const primary = displayName ?? username ?? "Verwaltung";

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
            <span className="truncate text-table font-medium text-text-primary">{primary}</span>
            <span className="truncate text-caption text-text-secondary">Verwaltung</span>
          </span>
          <ChevronDown className="size-4 shrink-0 text-text-secondary" strokeWidth={1.75} aria-hidden="true" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" side="top" className="w-52">
          <DropdownMenuItem onClick={logout}>
            <LogOut className="size-4" strokeWidth={1.75} aria-hidden="true" />
            Abmelden
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
