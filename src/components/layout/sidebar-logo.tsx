import Image from "next/image";
import Link from "next/link";

/**
 * Sidebar header (Michael, 16 Dec 2026): a teal tile with the house mark of
 * the real logo in white, then "Pflegedienst Jung" / "Abrechnung". The login
 * page keeps the full-colour logo.
 */
export function SidebarLogo({ onNavigate }: { onNavigate?: () => void }) {
  return (
    <Link
      href="/dashboard"
      onClick={onNavigate}
      aria-label="Pflegedienst Jung, Abrechnung – zur Übersicht"
      className="flex w-fit items-center gap-2.5 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-sidebar"
    >
      <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary">
        <Image src="/brand/logo-mark-white.png" alt="" width={20} height={20} priority className="size-5" />
      </span>
      <span className="flex flex-col">
        <span className="text-[0.9375rem] leading-5 font-semibold tracking-[-0.01em] text-text-primary">Pflegedienst Jung</span>
        <span className="text-caption text-text-secondary">Abrechnung</span>
      </span>
    </Link>
  );
}
