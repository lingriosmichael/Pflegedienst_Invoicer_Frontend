import Link from "next/link";
import { HeartPulse } from "lucide-react";

import { APP_TITLE } from "@/lib/config";
import { NavList } from "./nav-list";
import { SidebarProfile } from "./sidebar-profile";

export function Sidebar() {
  return (
    <aside className="fixed inset-y-0 left-0 z-30 hidden w-[232px] flex-col border-r border-sidebar-border bg-sidebar lg:flex">
      <div className="flex h-16 items-center gap-2 px-4">
        <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary-soft text-primary">
          <HeartPulse className="size-[18px]" strokeWidth={2} />
        </span>
        <Link href="/dashboard" className="truncate text-[15px] font-semibold text-foreground">
          {APP_TITLE}
        </Link>
      </div>

      <div className="flex-1 overflow-y-auto px-3 py-2">
        <NavList />
      </div>

      <div className="px-3 pb-4">
        <SidebarProfile />
      </div>
    </aside>
  );
}
