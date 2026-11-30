"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { clientApi, setCsrfToken, type InboxItemWire, type InboxCountsWire } from "@/lib/client-api";
import { QuickPrintButton } from "@/components/QuickPrintButton";

type Filter = "open" | "done" | "all";

export default function InboxPage() {
  const [filter, setFilter] = useState<Filter>("open");
  const [items, setItems] = useState<InboxItemWire[]>([]);
  const [counts, setCounts] = useState<InboxCountsWire>({ open: 0, done: 0, all: 0 });

  const load = useCallback(async (f: Filter) => {
    const res = await clientApi.inbox(f);
    setItems(res.items);
    setCounts(res.counts);
  }, []);

  useEffect(() => {
    clientApi
      .me()
      .then((me) => {
        if (me.csrfToken) setCsrfToken(me.csrfToken);
        return load(filter);
      })
      .catch(() => {
        window.location.href = "/login";
      });
  }, [filter, load]);

  async function toggleDone(item: InboxItemWire) {
    await clientApi.patchItem(item.id, { status: item.done ? "TODO" : "DONE" });
    await load(filter);
  }

  const tabs: { id: Filter; label: string }[] = [
    { id: "open", label: "Open" },
    { id: "done", label: "Done" },
    { id: "all", label: "All" },
  ];

  return (
    <div className="min-h-dvh bg-stone-950 px-4 py-5 pb-20 text-stone-100">
      <header className="mb-4">
        <Link href="/" className="text-sm text-amber-400">
          ← Home
        </Link>
        <h1 className="mt-2 text-lg font-semibold">Inbox</h1>
        <p className="text-xs text-stone-400">All lists — open and done items</p>
      </header>
      <div className="mb-4 flex gap-2">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setFilter(t.id)}
            className={`flex-1 rounded-xl py-2 text-sm font-medium ${
              filter === t.id ? "bg-amber-500 text-stone-950" : "bg-stone-800"
            }`}
          >
            {t.label} ({counts[t.id]})
          </button>
        ))}
      </div>
      <ul className="space-y-2">
        {items.map((item) => (
          <li
            key={item.id}
            className="flex items-start gap-2 rounded-xl border border-stone-800 bg-stone-900/40 p-3 text-sm"
          >
            <button
              type="button"
              aria-label={item.done ? "Reopen" : "Complete"}
              onClick={() => toggleDone(item)}
              className={`mt-0.5 h-5 w-5 shrink-0 rounded border ${
                item.done ? "border-emerald-500 bg-emerald-500" : "border-stone-600"
              }`}
            />
            <div className="flex-1">
              <p className={item.done ? "text-stone-500 line-through" : ""}>{item.title}</p>
              <p className="text-xs text-stone-500">{item.listTitle}</p>
              {item.done && (item.completedAt || item.completedBy) ? (
                <p className="mt-1 text-xs text-amber-400/80">
                  Done
                  {item.completedBy ? ` by ${item.completedBy}` : ""}
                  {item.completedAt
                    ? ` · ${new Date(item.completedAt).toLocaleDateString(undefined, {
                        month: "short",
                        day: "numeric",
                      })}`
                    : ""}
                </p>
              ) : item.dueAt ? (
                <p className="mt-1 text-xs text-amber-400">
                  Due {new Date(item.dueAt).toLocaleDateString()}
                </p>
              ) : null}
            </div>
            <QuickPrintButton
              compact
              preview={{ kind: "item", itemId: item.id, label: item.title }}
              source={{ sourceItemId: item.id }}
            />
          </li>
        ))}
      </ul>
      {items.length === 0 ? (
        <p className="mt-10 text-center text-stone-500">Nothing in this view.</p>
      ) : null}
    </div>
  );
}