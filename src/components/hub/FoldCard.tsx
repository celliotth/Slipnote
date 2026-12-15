"use client";

import { useState } from "react";

const card = "rounded-2xl border border-[var(--line)] bg-[var(--surface)]";

/**
 * A settings card that folds up to its title. Closed by default so the page isn't a wall of
 * settings; each card remembers on this device whether you left it open.
 */
export function FoldCard({
  title,
  children,
  className = "mt-6",
  alert = false,
}: {
  title: string;
  children: React.ReactNode;
  className?: string;
  /** Something in here needs fixing: start open so the warning is seen. */
  alert?: boolean;
}) {
  const key = `slipnote-tvhub-open:${title}`;
  const [open, setOpen] = useState(() => {
    try {
      return alert || (typeof window !== "undefined" && window.localStorage.getItem(key) === "1");
    } catch {
      return false;
    }
  });
  return (
    <details
      className={`${card} ${className} group`}
      role="group"
      aria-label={title}
      open={open}
      onToggle={(e) => {
        const next = e.currentTarget.open;
        if (next === open) return;
        setOpen(next);
        try {
          window.localStorage.setItem(key, next ? "1" : "0");
        } catch {
          // Private mode: it just won't be remembered.
        }
      }}
    >
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 rounded-2xl p-4 outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] [&::-webkit-details-marker]:hidden">
        <span role="heading" aria-level={2} className="font-medium">
          {title}
          {alert ? <span className="ml-2 inline-block h-2 w-2 rounded-full bg-amber-400 align-middle" title="Needs a look" /> : null}
        </span>
        <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0 text-[var(--muted)] transition-transform group-open:rotate-180" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M6 9l6 6 6-6" />
        </svg>
      </summary>
      <div className="px-4 pb-4">{children}</div>
    </details>
  );
}
