"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { clientApi } from "@/lib/client-api";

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
const ChevronIcon = ({ className }: IconProps) => (
  <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M6 9l6 6 6-6" />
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

const SIDEBAR: { title?: string; links: { href: string; label: string; adminOnly?: boolean; hideForChild?: boolean }[] }[] = [
  {
    links: [
      { href: "/", label: "Home" },
      { href: "/board", label: "Board" },
      { href: "/inbox", label: "Inbox" },
    ],
  },
  {
    title: "Write and send",
    links: [
      { href: "/voice", label: "Voice note" },
      { href: "/surprise", label: "Surprise notes" },
      { href: "/scheduled", label: "Scheduled notes" },
      { href: "/notes", label: "All notes" },
    ],
  },
  {
    title: "Around the house",
    links: [
      { href: "/today", label: "Today" },
      { href: "/tv-hub", label: "TV hub", hideForChild: true },
      { href: "/shopping", label: "Shopping" },
      { href: "/meals", label: "Meals" },
      { href: "/kids", label: "Kids' chores" },
      { href: "/feed", label: "Feed" },
    ],
  },
  {
    title: "Printer",
    links: [
      { href: "/slips", label: "Printed slips" },
      { href: "/people", label: "People", adminOnly: true },
      { href: "/backups", label: "Backups", adminOnly: true },
      { href: "/diagnostics", label: "Troubleshooting", hideForChild: true },
      { href: "/settings", label: "Settings", hideForChild: true },
    ],
  },
];

/** The titled sidebar group that holds the page you are on ("" when it is a top link). */
function groupFor(is: (p: string) => boolean): string {
  return SIDEBAR.find((g) => g.title && g.links.some((l) => is(l.href)))?.title ?? "";
}

function Sidebar({ is }: { is: (p: string) => boolean }) {
  const [signingOut, setSigningOut] = useState(false);
  // One group open at a time, like a drop-down. It starts on the group of the page you are on,
  // and moves there again whenever you go to a page in another group.
  const here = groupFor(is);
  const [openGroup, setOpenGroup] = useState<string | null>(here);
  const [lastHere, setLastHere] = useState(here);
  if (here !== lastHere) {
    setLastHere(here);
    if (here) setOpenGroup(here);
  }
  const [isAdmin, setIsAdmin] = useState(false);
  const [isChild, setIsChild] = useState(false);
  useEffect(() => {
    clientApi
      .me()
      .then((me) => {
        setIsAdmin(me.user.role === "ADMIN");
        setIsChild(me.user.role === "CHILD");
      })
      .catch(() => undefined);
  }, []);
  async function signOut() {
    setSigningOut(true);
    try {
      const me = await clientApi.me();
      await fetch("/api/auth/logout", { method: "POST", headers: { "x-csrf-token": me.csrfToken ?? "" } });
    } finally {
      window.location.href = "/login";
    }
  }
  return (
    <aside
      aria-label="Main"
      className="fixed inset-y-0 left-0 z-30 hidden w-60 flex-col border-r border-[var(--line)] bg-[var(--background)] px-4 py-6 md:flex"
    >
      <Link href="/" className="px-3 text-xl font-semibold tracking-tight outline-none focus-visible:text-[var(--accent)]">
        Slipnote
      </Link>
      <Link
        href="/quick-print"
        className="mt-6 flex items-center justify-center gap-2 rounded-xl bg-[var(--accent)] py-2.5 text-[15px] font-semibold text-[var(--background)] outline-none ring-offset-2 ring-offset-[var(--background)] focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
      >
        <PenIcon className="h-4 w-4" />
        Write a note
      </Link>
      <nav className="mt-6 flex-1 overflow-y-auto">
        {SIDEBAR.map((g, i) => {
          const links = g.links.filter((l) => (!l.adminOnly || isAdmin) && !(l.hideForChild && isChild));
          if (!links.length) return null;
          const key = g.title ?? "";
          const open = !g.title || openGroup === key;
          return (
            <div key={i} className={i === 0 ? "" : "mt-3"}>
              {g.title ? (
                <button
                  type="button"
                  aria-expanded={open}
                  onClick={() => setOpenGroup(open ? null : key)}
                  className={`mb-1 flex w-full items-center gap-2 rounded-md px-3 py-1 text-left text-xs outline-none hover:text-[var(--foreground)] focus-visible:ring-2 focus-visible:ring-[var(--accent)] ${
                    !open && key === here ? "font-medium text-[var(--accent)]" : "text-[var(--muted)]"
                  }`}
                >
                  <span>{g.title}</span>
                  {!open && key === here ? <span className="sr-only">(the page you are on is in here)</span> : null}
                  <span className="h-px flex-1 bg-[var(--line)]" aria-hidden />
                  <ChevronIcon className={`h-3.5 w-3.5 shrink-0 transition-transform ${open ? "" : "-rotate-90"}`} />
                </button>
              ) : null}
              {open ? (
                <ul>
                  {links.map((l) => (
                    <li key={l.href}>
                      <Link
                        href={l.href}
                        aria-current={is(l.href) ? "page" : undefined}
                        className={`block rounded-lg px-3 py-1.5 text-[15px] outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] ${
                          is(l.href)
                            ? "bg-[var(--surface)] font-medium text-[var(--accent)]"
                            : "text-[var(--foreground)]/80 hover:bg-[var(--surface)]"
                        }`}
                      >
                        {l.label}
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          );
        })}
      </nav>
      <button
        type="button"
        onClick={() => signOut()}
        disabled={signingOut}
        className="mt-4 rounded-lg px-3 py-2 text-left text-[15px] text-[var(--muted)] outline-none hover:bg-[var(--surface)] focus-visible:ring-2 focus-visible:ring-[var(--accent)] disabled:opacity-50"
      >
        {signingOut ? "Signing out…" : "Sign out"}
      </button>
    </aside>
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
  const moreRoutes = ["/more", "/people", "/diagnostics", "/kids", "/meals", "/voice", "/feed", "/slips", "/settings", "/scheduled", "/surprise", "/notes", "/shopping", "/today", "/sent", "/tv-hub", "/backups"];

  return (
    <>
    <Sidebar is={is} />
    <nav
      aria-label="Main"
      className="fixed inset-x-0 bottom-0 z-30 border-t border-[var(--line)] md:hidden bg-[var(--background)]/90 backdrop-blur-md"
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
    </>
  );
}
