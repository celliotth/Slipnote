"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { clientApi } from "@/lib/client-api";

type Item = Awaited<ReturnType<typeof clientApi.setupChecklist>>["items"][number];
const KEY = "slipnote.setupChecklist.dismissed";

/** A short to-do list for the admin: what is left to set up. Hides itself once the basics are done. */
export function SetupChecklist() {
  const [items, setItems] = useState<Item[] | null>(null);
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    try {
      if (window.localStorage.getItem(KEY) === "1") setHidden(true);
    } catch {
      /* storage unavailable: just show it */
    }
    clientApi
      .me()
      .then((me) => (me.user.role === "ADMIN" ? clientApi.setupChecklist() : null))
      .then((res) => {
        if (!res) return;
        // The server only knows the configured address; the browser knows whether this page is secure right now.
        setItems(res.items.map((i) => (i.clientCheck ? { ...i, done: i.done || window.isSecureContext } : i)));
      })
      .catch(() => setItems(null));
  }, []);

  if (!items || hidden) return null;
  const todo = items.filter((i) => !i.done && !i.optional);
  if (todo.length === 0) return null;
  const done = items.filter((i) => !i.optional && i.done).length;
  const total = items.filter((i) => !i.optional).length;

  return (
    <section className="mt-6 rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-4 md:max-w-2xl" aria-label="Finish setting up">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-[15px] font-semibold">Finish setting up</h2>
        <span className="text-xs text-[var(--muted)]">
          {done} of {total} done
        </span>
      </div>
      <ul className="mt-2 divide-y divide-[var(--line)]">
        {items.map((i) => (
          <li key={i.id} className="py-2">
            <Link href={i.href} className="flex items-start gap-3 outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]">
              <span aria-hidden className={`mt-0.5 h-4 w-4 shrink-0 rounded-full border ${i.done ? "border-[var(--accent)] bg-[var(--accent)]" : "border-[var(--line)]"}`} />
              <span className="min-w-0">
                <span className={`block text-[15px] ${i.done ? "text-[var(--muted)] line-through" : ""}`}>{i.title}</span>
                {!i.done ? <span className="block text-xs text-[var(--muted)]">{i.hint}</span> : null}
              </span>
            </Link>
          </li>
        ))}
      </ul>
      <button
        type="button"
        className="mt-2 text-xs text-[var(--muted)] underline"
        onClick={() => {
          try {
            window.localStorage.setItem(KEY, "1");
          } catch {
            /* ignore */
          }
          setHidden(true);
        }}
      >
        Hide this
      </button>
    </section>
  );
}
