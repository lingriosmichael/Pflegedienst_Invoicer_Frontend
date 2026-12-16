import { NavList } from "./nav-list";
import { SidebarLogo } from "./sidebar-logo";
import { SidebarProfile } from "./sidebar-profile";

export function Sidebar() {
  return (
    <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col border-r border-sidebar-border bg-sidebar lg:flex">
      <div className="flex h-24 shrink-0 items-center px-4">
        <SidebarLogo />
      </div>

      {/* 256 px, not 232: the glossary labels ("Rechnungen ausstellen") need it at text-table. */}
      <div className="flex-1 overflow-y-auto px-2 pb-4">
        <NavList />
      </div>

      <div className="px-3 pb-4">
        <SidebarProfile />
      </div>
    </aside>
  );
}
