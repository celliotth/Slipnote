"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect } from "react";

const HIDDEN = ["/login", "/setup", "/reveal", "/demo"];

export function useShowNav(): boolean {
  const pathname = usePathname() ?? "";
  return !HIDDEN.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

type IconProps = { className?: string };

const HomeIcon = ({ className }: IconProps) => (
  <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M4 11l8-7 8 7v8a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1z" />
  </svg>
);
const ListIcon = ({ className }: IconProps) => (
  <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M9 6h11M9 12h11M9 18h11" />
    <path d="M4 6l1 1 2-2M4 12l1 1 2-2M4 18l1 1 2-2" />
  </svg>
);
const InboxIcon = ({ className }: IconProps) => (
  <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M4 13l2-7h12l2 7v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1z" />
    <path d="M4 13h5l1 2h4l1-2h5" />
  </svg>
);
const MoreIcon = ({ className }: IconProps) => (
  <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden>
    <circle cx="5.5" cy="12" r="1.6" />
    <circle cx="12" cy="12" r="1.6" />
    <circle cx="18.5" cy="12" r="1.6" />
  </svg>
);
const PenIcon = ({ className }: IconProps) => (
  <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M12 5v14M5 12h14" />
  </svg>
);

function Tab({
  href,
  label,
  Icon,
  active,
}: {
  href: string;
  label: string;
  Icon: (p: IconProps) => React.ReactElement;
  active: boolean;
}) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={`flex flex-1 flex-col items-center justify-center gap-0.5 py-2 text-[11px] font-medium outline-none focus-visible:text-[var(--accent)] ${
        active ? "text-[var(--accent)]" : "text-[var(--muted)]"
      }`}
    >
      <Icon className="h-[22px] w-[22px]" />
      {label}
    </Link>
  );
}

export function BottomNav() {
  const pathname = usePathname() ?? "/";
  const show = useShowNav();
  useEffect(() => {
    document.body.dataset.nav = show ? "1" : "0";
  }, [show]);
  if (!show) return null;

  const is = (p: string) => (p === "/" ? pathname === "/" : pathname === p || pathname.startsWith(`${p}/`));
  const moreRoutes = ["/more", "/kids", "/meals", "/voice", "/feed", "/slips", "/settings", "/scheduled", "/surprise", "/notes", "/shopping", "/today", "/sent"];

  return (
    <nav
      aria-label="Main"
      className="fixed inset-x-0 bottom-0 z-30 border-t border-[var(--line)] bg-[var(--background)]/90 backdrop-blur-md"
      style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
    >
      <div className="mx-auto flex h-[var(--nav-h)] max-w-md items-stretch px-2">
        <Tab href="/" label="Home" Icon={HomeIcon} active={is("/")} />
        <Tab href="/board" label="Board" Icon={ListIcon} active={is("/board")} />
        <div className="flex flex-1 items-center justify-center">
          <Link
            href="/quick-print"
            aria-label="Write and print a note"
            className="-mt-5 flex h-14 w-14 items-center justify-center rounded-full bg-[var(--accent)] text-[var(--background)] shadow-[0_8px_22px_-6px_var(--accent-muted)] outline-none ring-offset-2 ring-offset-[var(--background)] focus-visible:ring-2 focus-visible:ring-[var(--accent)] active:scale-95"
          >
            <PenIcon className="h-6 w-6" />
          </Link>
        </div>
        <Tab href="/inbox" label="Inbox" Icon={InboxIcon} active={is("/inbox")} />
        <Tab href="/more" label="More" Icon={MoreIcon} active={moreRoutes.some(is)} />
      </div>
    </nav>
  );
}
