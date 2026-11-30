"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { BRAND } from "@/config/brand";
import { ReceiptPreview } from "@/components/ReceiptPreview";
import {
  clientApi,
  setCsrfToken,
  type PreviewItemWire,
  type TodoListWire,
} from "@/lib/client-api";
import { QuickPrintButton } from "@/components/QuickPrintButton";

export default function HomePage() {
  const [userName, setUserName] = useState<string>("");
  const [lists, setLists] = useState<TodoListWire[]>([]);
  const [newItem, setNewItem] = useState("");
  const [preview, setPreview] = useState<PreviewItemWire[] | null>(null);
  const [previewColumns, setPreviewColumns] = useState(48);
  const [pendingReceipt, setPendingReceipt] = useState<unknown>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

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
    load().catch(() => {
      window.location.href = "/login";
    });
  }, [load]);

  async function addItem(listId: string) {
    if (!newItem.trim()) return;
    await clientApi.createItem(listId, newItem.trim());
    setNewItem("");
    await load();
  }

  async function toggleItem(id: string, done: boolean) {
    await clientApi.patchItem(id, { status: done ? "TODO" : "DONE" });
    await load();
  }

  async function previewToday() {
    setStatus(null);
    const res = await clientApi.printPreview({ kind: "today" });
    setPreview(res.previewItems);
    setPreviewColumns(res.columns);
    setPendingReceipt(res.receipt);
  }

  async function sendPrint(label: string) {
    if (!pendingReceipt) return;
    await clientApi.printEnqueue({ label, receipt: pendingReceipt });
    setStatus("Sent to print queue");
  }

  const primaryList = lists[0];

  return (
    <div className="min-h-dvh bg-stone-950 text-stone-100">
      <header className="sticky top-0 z-10 border-b border-stone-800 bg-stone-950/95 px-4 py-3 backdrop-blur">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-lg font-semibold">{BRAND.name}</h1>
            <p className="text-xs text-stone-400">Hi, {userName}</p>
          </div>
          <nav className="flex gap-2 text-sm">
            <Link href="/today" className="rounded-lg bg-amber-500/90 px-2 py-2 text-stone-950">
              Today
            </Link>
            <Link href="/board" className="rounded-lg bg-stone-800 px-2 py-2">
              Board
            </Link>
            <Link href="/inbox" className="rounded-lg bg-stone-800 px-2 py-2">
              Inbox
            </Link>
            <Link href="/shopping" className="rounded-lg bg-stone-800 px-2 py-2">
              Shop
            </Link>
            <Link href="/kids" className="rounded-lg bg-stone-800 px-2 py-2">
              Kids
            </Link>
            <Link href="/meals" className="rounded-lg bg-stone-800 px-2 py-2">
              Meals
            </Link>
            <Link href="/voice" className="rounded-lg bg-amber-500/90 px-2 py-2 text-stone-950">
              Voice
            </Link>
            <Link href="/feed" className="rounded-lg bg-stone-800 px-3 py-2">
              Feed
            </Link>
            <Link href="/slips" className="rounded-lg bg-stone-800 px-2 py-2">
              Slips
            </Link>
            <Link href="/settings" className="rounded-lg bg-stone-800 px-2 py-2">
              Printer
            </Link>
          </nav>
        </div>
      </header>

      <main className="space-y-6 px-4 py-5 pb-24">
        <Link
          href="/quick-print"
          className="block rounded-2xl bg-gradient-to-r from-amber-500 to-amber-400 px-4 py-4 text-center text-base font-semibold text-stone-950 shadow-lg shadow-amber-500/20"
        >
          Quick print — love note, thinking of you…
        </Link>

        <section className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => previewToday().catch((e) => setStatus(e.message))}
            className="flex-1 rounded-xl bg-amber-500 py-3 text-sm font-medium text-stone-950"
          >
            Preview today
          </button>
          <button
            type="button"
            disabled={!pendingReceipt}
            onClick={() => sendPrint("Today slip").catch((e) => setStatus(e.message))}
            className="flex-1 rounded-xl border border-amber-500/50 py-3 text-sm disabled:opacity-40"
          >
            Print preview
          </button>
          <QuickPrintButton preview={{ kind: "today" }} className="w-full justify-center" />
        </section>

        {status ? <p className="text-center text-sm text-amber-300">{status}</p> : null}

        {preview ? (
          <section>
            <h2 className="mb-3 text-sm font-medium text-stone-400">Receipt preview</h2>
            <ReceiptPreview items={preview} columns={previewColumns} />
          </section>
        ) : null}

        <section>
          <h2 className="mb-3 text-sm font-medium text-stone-400">Lists</h2>
          {loading ? (
            <p className="text-sm text-stone-500">Loading…</p>
          ) : lists.length === 0 ? (
            <p className="text-sm text-stone-500">No lists yet.</p>
          ) : (
            lists.map((list) => (
              <TodoListCard
                key={list.id}
                list={list}
                onToggle={toggleItem}
              />
            ))
          )}
        </section>

        {primaryList ? (
          <section className="rounded-2xl border border-stone-800 bg-stone-900/50 p-4">
            <h2 className="text-sm text-stone-400">Quick add to {primaryList.title}</h2>
            <div className="mt-2 flex gap-2">
              <input
                className="flex-1 rounded-lg border border-stone-700 bg-stone-900 px-3 py-2 text-sm"
                placeholder="New todo"
                value={newItem}
                onChange={(e) => setNewItem(e.target.value)}
              />
              <button
                type="button"
                className="rounded-lg bg-stone-100 px-4 py-2 text-sm font-medium text-stone-900"
                onClick={() => addItem(primaryList.id).catch((e) => setStatus(e.message))}
              >
                Add
              </button>
            </div>
          </section>
        ) : null}
      </main>
    </div>
  );
}

function TodoListCard({
  list,
  onToggle,
}: {
  list: TodoListWire;
  onToggle: (id: string, done: boolean) => void;
}) {
  return (
    <div className="mb-4 rounded-2xl border border-stone-800 bg-stone-900/40 p-4">
      <h3 className="font-medium">{list.title}</h3>
      <ul className="mt-3 space-y-2">
        {list.items.map((item) => (
          <li key={item.id} className="flex items-start gap-2 text-sm">
            <button
              type="button"
              aria-label="Toggle done"
              onClick={() => onToggle(item.id, item.done)}
              className={`mt-0.5 h-5 w-5 shrink-0 rounded border ${
                item.done ? "border-emerald-500 bg-emerald-500" : "border-stone-600"
              }`}
            />
            <span className={`flex-1 ${item.done ? "text-stone-500 line-through" : ""}`}>
              {item.title}
              {item.streak > 0 ? (
                <span className="ml-2 text-xs text-amber-400">streak {item.streak}</span>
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