import { HelpLink, NavList } from "./nav-list";
import { SidebarLogo } from "./sidebar-logo";
import { SidebarProfile } from "./sidebar-profile";

// 248 px, as in Michael's mockup at 1440 px.
export function Sidebar() {
  return (
    <aside className="fixed inset-y-0 left-0 z-30 hidden w-62 flex-col border-r border-border-default bg-sidebar lg:flex">
      <div className="flex shrink-0 items-center px-[22px] pt-6 pb-7">
        <SidebarLogo />
      </div>

      <div className="flex-1 overflow-y-auto px-3.5 pb-4">
        <NavList />
      </div>

      <div className="px-3.5 pb-5">
        <HelpLink />
        <div className="mt-2">
          <SidebarProfile />
        </div>
      </div>
    </aside>
  );
}
