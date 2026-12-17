"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ReceiptPreview } from "@/components/ReceiptPreview";
import {
  clientApi,
  setCsrfToken,
  type PreviewItemWire,
  type TodoListWire,
} from "@/lib/client-api";
import { ComingUp } from "@/components/ComingUp";
import { SetupChecklist } from "@/components/SetupChecklist";
import { QuickPrintButton } from "@/components/QuickPrintButton";
import Link from "next/link";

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
  // Kept apart from action messages: it clears itself when the preview loads again.
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [printing, setPrinting] = useState(false);
  const [loading, setLoading] = useState(true);
  const [held, setHeld] = useState(0);
  const [mine, setMine] = useState<Awaited<ReturnType<typeof clientApi.myChores>> | null>(null);
  const [now, setNow] = useState<Date | null>(null);
  // The day picked on the "Coming up" calendar (null = today); the slip on the left follows it.
  const [slipDate, setSlipDate] = useState<string | null>(null);
  const slipDateRef = useRef<string | null>(null);
  const slipRequest = useRef(0);

  const loadSlip = useCallback(async () => {
    const date = slipDateRef.current;
    const ticket = ++slipRequest.current;
    let res: Awaited<ReturnType<typeof clientApi.printPreview>>;
    try {
      res = await clientApi.printPreview(date ? { kind: "today", date } : { kind: "today" });
    } catch (e) {
      if (ticket !== slipRequest.current) return; // an older day failed after a newer one was picked
      throw e;
    }
    if (ticket !== slipRequest.current) return; // a newer day was picked while this one loaded
    setPreviewError(null);
    setPreview(res.previewItems);
    setPendingReceipt(res.receipt);
  }, []);

  function pickDay(date: string | null) {
    slipDateRef.current = date;
    setSlipDate(date);
    setStatus(null);
    setPendingReceipt(null);
    setPreview(null);
    loadSlip().catch(() => setPreviewError("Couldn't load that day"));
  }

  const load = useCallback(async () => {
    const me = await clientApi.me();
    if (me.csrfToken) setCsrfToken(me.csrfToken);
    if (me.user.mustChangePassword) {
      window.location.href = "/login/change-password";
      return;
    }
    setUserName(me.user.name);
    if (me.user.role !== "CHILD") {
      clientApi
        .printJobs()
        .then((j) => setHeld(j.jobs.filter((x) => x.status === "HELD").length))
        .catch(() => undefined);
    }
    clientApi
      .myChores()
      .then(setMine)
      .catch(() => undefined);
    const { lists: data } = await clientApi.todos();
    setLists(data);
    setLoading(false);
  }, []);

  useEffect(() => {
    setNow(new Date());
    load()
      .then(() => {
        // The slip preview failing isn't a sign-in problem: say so beside it instead.
        loadSlip().catch(() => setPreviewError("Couldn't load that day"));
      })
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

  async function removeItem(id: string, title: string) {
    if (!window.confirm(`Remove "${title}" for good? It also stops counting toward "tasks completed yesterday".`)) return;
    try {
      await clientApi.deleteItem(id);
      await load();
      loadSlip().catch(() => undefined);
    } catch (e) {
      setStatus(e instanceof Error ? e.message : "Couldn't remove that");
    }
  }

  async function tickChore(id: string) {
    try {
      await clientApi.completeChore(id);
      setMine(await clientApi.myChores());
      loadSlip().catch(() => undefined); // keep the slip preview in step
      setStatus(null);
    } catch (e) {
      setStatus(e instanceof Error ? e.message : "Couldn't tick that off");
    }
  }

  async function printSlip() {
    if (!pendingReceipt) return;
    setPrinting(true);
    setStatus(null);
    try {
      await clientApi.printEnqueue({ label: slipDate ? `Slip for ${slipDate}` : "Today slip", receipt: pendingReceipt });
      setStatus("Sent to the printer");
    } catch (e) {
      setStatus(e instanceof Error ? e.message : "Could not print");
    } finally {
      setPrinting(false);
    }
  }

  const primaryList = lists[0];
  const slipDay = slipDate
    ? new Date(`${slipDate}T12:00:00`).toLocaleDateString(undefined, { weekday: "long", month: "short", day: "numeric" })
    : null;
  const date = now?.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" }) ?? "";
  // Finished tasks leave the main page; they wait in "Completed" in case of a mistake.
  const visibleLists = lists
    .map((l) => ({ ...l, items: l.items.filter((i) => !i.done) }))
    .filter((l) => l.items.length > 0);
  const completed = lists.flatMap((l) => l.items.filter((i) => i.done).map((i) => ({ ...i, listTitle: l.title })));

  return (
    <div className="mx-auto min-h-dvh max-w-md px-5 pb-40 pt-10 md:max-w-5xl md:px-10 md:pb-16 md:pt-14">
      <header>
        <h1 className="text-[26px] font-semibold leading-tight tracking-tight">
          {now ? greeting(now) : "\u00a0"}
          {now && userName ? `, ${userName}` : ""}
        </h1>
        <p className="mt-1 min-h-5 text-sm text-[var(--muted)]">{date}</p>
      </header>

      <SetupChecklist />

      {held > 0 ? (
        <Link
          href="/diagnostics"
          className="mt-6 block rounded-2xl border border-[var(--ember)] bg-[var(--surface)] px-4 py-3 outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] md:max-w-2xl"
        >
          <span className="block text-[15px] font-medium text-[var(--ember)]">
            {held} slip{held === 1 ? " is" : "s are"} on hold
          </span>
          <span className="block text-sm text-[var(--muted)]">The printer wasn&apos;t reachable. Fix it, then restart them here.</span>
        </Link>
      ) : null}

      {mine?.child ? (
        <section className="mt-6 md:max-w-2xl" aria-label="Your chores">
          <div className="flex items-baseline justify-between gap-3">
            <h2 className="text-[17px] font-semibold">Your chores</h2>
            <span className="text-sm text-[var(--muted)]">
              {mine.chores.filter((c) => c.done).length} of {mine.chores.length} done · {mine.child.points} points
              {mine.child.streak > 0 ? ` · ${mine.child.streak} day streak` : ""}
            </span>
          </div>
          {mine.chores.length === 0 ? (
            <p className="mt-2 text-sm text-[var(--muted)]">No chores today.</p>
          ) : (
            <ul className="mt-1 divide-y divide-[var(--line)]">
              {mine.chores.map((c) => (
                <li key={c.id} className="flex items-center gap-3 py-3">
                  <button
                    type="button"
                    role="checkbox"
                    aria-checked={c.done}
                    disabled={c.done}
                    aria-label={`${c.done ? "Done" : "Mark done"}: ${c.title}`}
                    onClick={() => tickChore(c.id)}
                    className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-[1.5px] outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] ${
                      c.done ? "border-[var(--accent)] bg-[var(--accent)]" : "border-[var(--muted)]"
                    }`}
                  >
                    {c.done ? (
                      <svg viewBox="0 0 24 24" className="h-4 w-4 text-[var(--background)]" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                        <path d="M5 12.5l4.5 4.5L19 7.5" />
                      </svg>
                    ) : null}
                  </button>
                  <span className={`min-w-0 flex-1 text-[16px] ${c.done ? "text-[var(--muted)] line-through" : ""}`}>{c.title}</span>
                  <span className="shrink-0 text-sm text-[var(--accent)]">+{c.points}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : null}

      <div className="md:mt-10 md:grid md:grid-cols-[minmax(0,22rem)_minmax(0,1fr)] md:items-start md:gap-14">
      <section className="mt-8 md:sticky md:top-10 md:mt-0" aria-label={slipDay ? `Slip for ${slipDay}` : "Today's slip"}>
        {slipDay ? (
          <div className="mb-3 flex items-center justify-between gap-3 rounded-xl border border-[var(--accent)] px-3 py-2 text-sm">
            <span>
              Showing <span className="font-medium">{slipDay}</span>
            </span>
            <button
              type="button"
              onClick={() => pickDay(null)}
              className="shrink-0 rounded-lg border border-[var(--line)] px-2.5 py-1 text-xs outline-none hover:bg-[var(--surface)] focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
            >
              Back to today
            </button>
          </div>
        ) : null}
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
            {printing ? "Sending…" : slipDay ? `Print ${slipDay.split(",")[0]}'s slip` : "Print today's slip"}
          </button>
        </div>
        <p aria-live="polite" className="mt-3 min-h-5 text-center text-sm text-[var(--muted)]">
          {[previewError, status].filter(Boolean).join(" · ")}
        </p>
      </section>

      <div className="md:flex md:flex-col">
      <section className="mt-6 md:order-2 md:mt-8" aria-label="Lists">
        {loading ? (
          <p className="text-sm text-[var(--muted)]">Loading…</p>
        ) : visibleLists.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[var(--line)] px-5 py-8 text-center">
            <p className="font-medium">{completed.length > 0 ? "Everything is done" : "Nothing on your lists yet"}</p>
            <p className="mt-1 text-sm text-[var(--muted)]">
              {completed.length > 0
                ? "Nice work. Add the next thing below."
                : "Add the first thing below and it shows up on today\u2019s slip."}
            </p>
          </div>
        ) : (
          visibleLists.map((list) => <TodoList key={list.id} list={list} onToggle={toggleItem} meName={userName} />)
        )}

        {completed.length > 0 ? (
          <details className="settings-group mt-8 border-t border-[var(--line)]">
            <summary className="flex cursor-pointer items-center justify-between py-3 text-sm text-[var(--muted)] outline-none focus-visible:text-[var(--foreground)]">
              <span>Completed ({completed.length})</span>
              <svg viewBox="0 0 24 24" className="chev h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d="M9 6l6 6-6 6" />
              </svg>
            </summary>
            <ul className="divide-y divide-[var(--line)]">
              {completed.map((item) => (
                <li key={item.id} className="flex items-center gap-3 py-2.5">
                  <span className="min-w-0 flex-1 text-[15px] text-[var(--muted)] line-through">
                    {item.title}
                    <span className="ml-2 text-xs no-underline">{item.listTitle}</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => toggleItem(item.id, true)}
                    className="shrink-0 rounded-lg border border-[var(--line)] px-2.5 py-1 text-xs outline-none hover:bg-[var(--surface)] focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
                    aria-label={`Undo: ${item.title}`}
                  >
                    Undo
                  </button>
                  <button
                    type="button"
                    onClick={() => removeItem(item.id, item.title)}
                    className="shrink-0 rounded-lg border border-[var(--line)] px-2.5 py-1 text-xs text-[var(--ember)] outline-none hover:bg-[var(--surface)] focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
                    aria-label={`Remove: ${item.title}`}
                  >
                    Remove
                  </button>
                </li>
              ))}
            </ul>
          </details>
        ) : null}

        <ComingUp picked={slipDate} onPick={pickDay} />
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
  meName,
}: {
  list: TodoListWire;
  onToggle: (id: string, done: boolean) => void;
  meName: string;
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
              {item.assignee && item.assignee.name !== meName ? (
                <span className="ml-2 text-xs text-[var(--muted)]">for {item.assignee.name}</span>
              ) : null}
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
