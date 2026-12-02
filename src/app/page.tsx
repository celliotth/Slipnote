"use client";

import { useCallback, useEffect, useState } from "react";
import { ReceiptPreview } from "@/components/ReceiptPreview";
import {
  clientApi,
  setCsrfToken,
  type PreviewItemWire,
  type TodoListWire,
} from "@/lib/client-api";
import { QuickPrintButton } from "@/components/QuickPrintButton";

function greeting(date: Date): string {
  const h = date.getHours();
  if (h < 5) return "Up late";
  if (h < 12) return "Good morning";
  if (h < 18) return "Good afternoon";
  return "Good evening";
}

export default function HomePage() {
  const [userName, setUserName] = useState("");
  const [lists, setLists] = useState<TodoListWire[]>([]);
  const [newItem, setNewItem] = useState("");
  const [preview, setPreview] = useState<PreviewItemWire[] | null>(null);
  const [pendingReceipt, setPendingReceipt] = useState<unknown>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [printing, setPrinting] = useState(false);
  const [loading, setLoading] = useState(true);
  const [now, setNow] = useState<Date | null>(null);

  const loadSlip = useCallback(async () => {
    const res = await clientApi.printPreview({ kind: "today" });
    setPreview(res.previewItems);
    setPendingReceipt(res.receipt);
  }, []);

  const load = useCallback(async () => {
    const me = await clientApi.me();
    if (me.csrfToken) setCsrfToken(me.csrfToken);
    if (me.user.mustChangePassword) {
      window.location.href = "/login/change-password";
      return;
    }
    setUserName(me.user.name);
    const { lists: data } = await clientApi.todos();
    setLists(data);
    setLoading(false);
  }, []);

  useEffect(() => {
    setNow(new Date());
    load()
      .then(() => loadSlip())
      .catch(() => {
        window.location.href = "/login";
      });
  }, [load, loadSlip]);

  async function addItem(listId: string) {
    if (!newItem.trim()) return;
    await clientApi.createItem(listId, newItem.trim());
    setNewItem("");
    await load();
    loadSlip().catch(() => undefined);
  }

  async function toggleItem(id: string, done: boolean) {
    await clientApi.patchItem(id, { status: done ? "TODO" : "DONE" });
    await load();
    loadSlip().catch(() => undefined);
  }

  async function printSlip() {
    if (!pendingReceipt) return;
    setPrinting(true);
    setStatus(null);
    try {
      await clientApi.printEnqueue({ label: "Today slip", receipt: pendingReceipt });
      setStatus("Sent to the printer");
    } catch (e) {
      setStatus(e instanceof Error ? e.message : "Could not print");
    } finally {
      setPrinting(false);
    }
  }

  const primaryList = lists[0];
  const date = now?.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" }) ?? "";
  const visibleLists = lists.filter((l) => l.items.length > 0);

  return (
    <div className="mx-auto min-h-dvh max-w-md px-5 pb-40 pt-10 md:max-w-5xl md:px-10 md:pb-16 md:pt-14">
      <header>
        <h1 className="text-[26px] font-semibold leading-tight tracking-tight">
          {now ? greeting(now) : "\u00a0"}
          {now && userName ? `, ${userName}` : ""}
        </h1>
        <p className="mt-1 min-h-5 text-sm text-[var(--muted)]">{date}</p>
      </header>

      <div className="md:mt-10 md:grid md:grid-cols-[minmax(0,22rem)_minmax(0,1fr)] md:items-start md:gap-14">
      <section className="mt-8 md:sticky md:top-10 md:mt-0" aria-label="Today's slip">
        {preview ? (
          <ReceiptPreview items={preview} bare />
        ) : (
          <div className="slip h-56 animate-pulse opacity-60" aria-hidden />
        )}
        <div className="mt-5 flex items-center gap-4">
          <button
            type="button"
            onClick={() => printSlip()}
            disabled={!pendingReceipt || printing}
            className="glow-accent flex-1 rounded-2xl bg-[var(--accent)] py-3.5 text-base font-semibold text-[var(--background)] outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--background)] active:scale-[0.99] disabled:opacity-40"
          >
            {printing ? "Sending…" : "Print today's slip"}
          </button>
        </div>
        <p aria-live="polite" className="mt-3 min-h-5 text-center text-sm text-[var(--muted)]">
          {status}
        </p>
      </section>

      <div className="md:flex md:flex-col">
      <section className="mt-6 md:order-2 md:mt-8" aria-label="Lists">
        {loading ? (
          <p className="text-sm text-[var(--muted)]">Loading…</p>
        ) : visibleLists.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[var(--line)] px-5 py-8 text-center">
            <p className="font-medium">Nothing on your lists yet</p>
            <p className="mt-1 text-sm text-[var(--muted)]">Add the first thing below and it shows up on today&apos;s slip.</p>
          </div>
        ) : (
          visibleLists.map((list) => <TodoList key={list.id} list={list} onToggle={toggleItem} />)
        )}
      </section>

      {primaryList ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            addItem(primaryList.id).catch((err) => setStatus(err.message));
          }}
          className="composer-fixed mx-auto max-w-md px-4 md:order-1 md:mx-0 md:px-0"
        >
          <div className="flex items-center gap-2 rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-1.5 pl-4 shadow-[0_12px_30px_-12px_rgba(0,0,0,0.6)]">
            <input
              className="min-w-0 flex-1 bg-transparent py-2 text-[15px] outline-none placeholder:text-[var(--muted)]"
              placeholder={`Add to ${primaryList.title}`}
              aria-label={`Add to ${primaryList.title}`}
              value={newItem}
              onChange={(e) => setNewItem(e.target.value)}
            />
            <button
              type="submit"
              disabled={!newItem.trim()}
              className="rounded-xl bg-[var(--foreground)] px-4 py-2 text-sm font-semibold text-[var(--background)] outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] disabled:opacity-30"
            >
              Add
            </button>
          </div>
        </form>
      ) : null}
      </div>
      </div>
    </div>
  );
}

function TodoList({
  list,
  onToggle,
}: {
  list: TodoListWire;
  onToggle: (id: string, done: boolean) => void;
}) {
  return (
    <div className="mt-7 first:mt-0">
      <h2 className="mb-1 text-sm font-medium text-[var(--muted)]">{list.title}</h2>
      <ul className="divide-y divide-[var(--line)]">
        {list.items.map((item) => (
          <li key={item.id} className="flex items-center gap-3 py-3">
            <button
              type="button"
              role="checkbox"
              aria-checked={item.done}
              aria-label={`${item.done ? "Mark not done" : "Mark done"}: ${item.title}`}
              onClick={() => onToggle(item.id, item.done)}
              className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-[1.5px] outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] ${
                item.done ? "border-[var(--accent)] bg-[var(--accent)]" : "border-[var(--muted)]"
              }`}
            >
              {item.done ? (
                <svg viewBox="0 0 24 24" className="h-3.5 w-3.5 text-[var(--background)]" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  <path d="M5 12.5l4.5 4.5L19 7.5" />
                </svg>
              ) : null}
            </button>
            <span className={`min-w-0 flex-1 text-[15px] ${item.done ? "text-[var(--muted)] line-through" : ""}`}>
              {item.title}
              {item.streak > 0 ? (
                <span className="ml-2 text-xs text-[var(--ember)]">{item.streak} day streak</span>
              ) : null}
            </span>
            <QuickPrintButton
              compact
              preview={{ kind: "item", itemId: item.id, label: item.title }}
              source={{ sourceItemId: item.id }}
            />
          </li>
        ))}
      </ul>
    </div>
  );
}
