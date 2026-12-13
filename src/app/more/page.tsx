"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { clientApi, setCsrfToken } from "@/lib/client-api";

const GROUPS: { title: string; links: { href: string; label: string; hint: string; adminOnly?: boolean; hideForChild?: boolean }[] }[] = [
  {
    title: "Write and send",
    links: [
      { href: "/voice", label: "Voice note", hint: "Talk, and it becomes a slip" },
      { href: "/surprise", label: "Surprise notes", hint: "Hidden notes revealed with a QR code" },
      { href: "/scheduled", label: "Scheduled notes", hint: "Print something later" },
      { href: "/notes", label: "All notes", hint: "Search what you've written" },
    ],
  },
  {
    title: "Around the house",
    links: [
      { href: "/today", label: "Today", hint: "Calendar events and tasks" },
      { href: "/tv-hub", label: "TV hub", hint: "Calendar, weather and photos on the TV", hideForChild: true },
      { href: "/shopping", label: "Shopping", hint: "The shared grocery list" },
      { href: "/meals", label: "Meals", hint: "Dinner plan for the week" },
      { href: "/kids", label: "Kids' chores", hint: "Chores and streaks" },
      { href: "/feed", label: "Feed", hint: "What's happened lately" },
    ],
  },
  {
    title: "Printer and account",
    links: [
      { href: "/slips", label: "Printed slips", hint: "History and reprints" },
      { href: "/people", label: "People", hint: "Add or remove who can sign in", adminOnly: true },
      { href: "/backups", label: "Backups", hint: "Automatic copies and restore", adminOnly: true },
      { href: "/diagnostics", label: "Troubleshooting", hint: "Printer status and activity log", hideForChild: true },
      { href: "/settings", label: "Settings", hint: "Printer, partner, calendars, access", hideForChild: true },
    ],
  },
];

export default function MorePage() {
  const [signingOut, setSigningOut] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [isChild, setIsChild] = useState(false);

  useEffect(() => {
    clientApi
      .me()
      .then((me) => {
        if (me.csrfToken) setCsrfToken(me.csrfToken);
        setIsAdmin(me.user.role === "ADMIN");
        setIsChild(me.user.role === "CHILD");
      })
      .catch(() => {
        window.location.href = "/login";
      });
  }, []);

  async function signOut() {
    setSigningOut(true);
    try {
      await fetch("/api/auth/logout", { method: "POST", headers: { "x-csrf-token": (await clientApi.me()).csrfToken ?? "" } });
    } finally {
      window.location.href = "/login";
    }
  }

  return (
    <div className="mx-auto min-h-dvh max-w-md px-5 pt-10 md:max-w-2xl md:px-10 md:pt-14">
      <h1 className="text-[26px] font-semibold tracking-tight">More</h1>
      {GROUPS.map((g) => (
        <section key={g.title} className="mt-8" aria-label={g.title}>
          <h2 className="mb-1 text-sm font-medium text-[var(--muted)]">{g.title}</h2>
          <ul className="divide-y divide-[var(--line)] border-y border-[var(--line)]">
            {g.links.filter((l) => (!l.adminOnly || isAdmin) && !(l.hideForChild && isChild)).map((l) => (
              <li key={l.href}>
                <Link
                  href={l.href}
                  className="flex items-center justify-between gap-4 py-3.5 outline-none focus-visible:bg-[var(--surface)]"
                >
                  <span>
                    <span className="block text-[15px] font-medium">{l.label}</span>
                    <span className="block text-sm text-[var(--muted)]">{l.hint}</span>
                  </span>
                  <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0 text-[var(--muted)]" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                    <path d="M9 6l6 6-6 6" />
                  </svg>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
      <button
        type="button"
        onClick={() => signOut()}
        disabled={signingOut}
        className="mt-8 w-full rounded-2xl border border-[var(--line)] py-3 text-[15px] text-[var(--muted)] outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] disabled:opacity-50"
      >
        {signingOut ? "Signing out…" : "Sign out"}
      </button>
    </div>
  );
}
