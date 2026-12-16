import Image from "next/image";
import Link from "next/link";

/**
 * The real logo, full colour, 168 px wide, in the sidebar header only
 * (brand-to-code §6). The link carries the name; the image is decorative.
 */
export function SidebarLogo({ onNavigate }: { onNavigate?: () => void }) {
  return (
    <Link
      href="/dashboard"
      onClick={onNavigate}
      aria-label="Pflegedienst Jung – zur Übersicht"
      className="block w-fit rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-sidebar"
    >
      <Image src="/brand/logo.png" alt="" width={168} height={64} priority className="h-16 w-[168px] object-contain" />
    </Link>
  );
}
