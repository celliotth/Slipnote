"use client";

import Link from "next/link";
import { ColorPicker } from "@/components/hub/ColorPicker";
import { HUB_PALETTE } from "@/lib/hub/screen-care";
import { useCallback, useEffect, useState } from "react";
import { QuickPrintButton } from "@/components/QuickPrintButton";
import { VisibilityToggle, type VisibilityChoice } from "@/components/VisibilityToggle";
import { GoogleCalendarPicker } from "@/components/hub/GoogleCalendarPicker";
import { clientApi, setCsrfToken, type CalendarSourceWire, type TodayEventWire } from "@/lib/client-api";

export default function TodayPage() {
  const [localDate, setLocalDate] = useState("");
  const [timeZone, setTimeZone] = useState("");
  const [events, setEvents] = useState<TodayEventWire[]>([]);
  const [todos, setTodos] = useState<
    { id: string; title: string; done: boolean; dueAt: string | null }[]
  >([]);
  const [sources, setSources] = useState<CalendarSourceWire[]>([]);
  const [tests, setTests] = useState<Record<string, Awaited<ReturnType<typeof clientApi.testCalendar>> | "busy">>({});
  const [googleEnabled, setGoogleEnabled] = useState(false);
  const [icsLabel, setIcsLabel] = useState("Family calendar");
  const [icsUrl, setIcsUrl] = useState("");
  const [icsVisibility, setIcsVisibility] = useState<VisibilityChoice>("shared");
  const [msg, setMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    const me = await clientApi.me();
    if (me.csrfToken) setCsrfToken(me.csrfToken);
    const data = await clientApi.today();
    setLocalDate(data.localDate);
    setTimeZone(data.timeZone);
    setEvents(data.events);
    setTodos(data.todos);
    setSources(data.sources);
    setGoogleEnabled(data.googleCalendarEnabled);
  }, []);

  useEffect(() => {
    load().catch(() => {
      window.location.href = "/login";
    });
  }, [load]);

  async function addIcs() {
    setMsg(null);
    await clientApi.addIcsCalendar({
      label: icsLabel,
      url: icsUrl,
      visibility: icsVisibility === "private" ? "PRIVATE" : "SHARED",
    });
    setIcsUrl("");
    setMsg("ICS calendar added");
    await load();
  }

  async function toggleSourceVisibility(source: CalendarSourceWire) {
    const next = source.visibility === "SHARED" ? "PRIVATE" : "SHARED";
    await clientApi.patchCalendarSource(source.id, { visibility: next });
    await load();
  }

  async function removeSource(id: string) {
    await clientApi.deleteCalendarSource(id);
    await load();
  }

  return (
    <div className="min-h-dvh bg-stone-950 px-4 py-5 pb-24 text-stone-100">
      <header className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="mt-1 text-lg font-semibold">Today</h1>
          <p className="text-xs text-stone-500">
            {localDate || "…"} · {timeZone}
          </p>
        </div>
        <QuickPrintButton preview={{ kind: "today" }} />
      </header>

      {msg ? <p className="mb-3 text-sm text-amber-300">{msg}</p> : null}

      <section className="mb-6 rounded-2xl border border-stone-800 bg-stone-900/40 p-4">
        <h2 className="text-sm font-medium text-stone-300">Calendars</h2>
        <ul className="mt-2 space-y-2 text-sm">
          {sources.map((s) => (
            <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-stone-950 px-3 py-2">
              <span>
                <span className="mr-2 inline-block align-middle">
                  <ColorPicker
                    label={s.label}
                    value={s.color ?? ""}
                    fallback={s.tvColor ?? HUB_PALETTE[0]!}
                    onChange={(color) => {
                      setSources((cur) => cur.map((x) => (x.id === s.id ? { ...x, color } : x)));
                      clientApi.patchCalendarSource(s.id, { color }).catch((err) => setMsg(err.message));
                    }}
                  />
                </span>
                {s.label} <span className="text-stone-500">({s.type})</span>
                {s.visibility === "PRIVATE" ? " 🔒" : ""}
                {s.syncError ? (
                  <span className="block text-xs text-rose-400">{s.syncError}</span>
                ) : s.lastSyncAt ? (
                  <span className="block text-xs text-stone-500">
                    Synced {new Date(s.lastSyncAt).toLocaleString()} · {s.eventCount ?? 0} upcoming{" "}
                    {s.eventCount === 1 ? "event" : "events"}
                  </span>
                ) : null}
              </span>
              <span className="flex gap-2">
                <button
                  type="button"
                  className="text-xs text-amber-400"
                  disabled={tests[s.id] === "busy"}
                  onClick={() => {
                    setTests((cur) => ({ ...cur, [s.id]: "busy" }));
                    clientApi
                      .testCalendar(s.id)
                      .then(async (r) => {
                        setTests((cur) => ({ ...cur, [s.id]: r }));
                        await load();
                      })
                      .catch((e) => {
                        setTests((cur) => {
                          const { [s.id]: _drop, ...rest } = cur;
                          void _drop;
                          return rest;
                        });
                        setMsg(e.message);
                      });
                  }}
                >
                  {tests[s.id] === "busy" ? "Testing…" : "Test"}
                </button>
                <button
                  type="button"
                  className="text-xs text-amber-400"
                  onClick={() => toggleSourceVisibility(s).catch((e) => setMsg(e.message))}
                >
                  {s.visibility === "SHARED" ? "Make private" : "Share"}
                </button>
                {s.visibility === "SHARED" ? (
                  <button
                    type="button"
                    className="text-xs text-amber-400"
                    title="Show this calendar on the TV hub"
                    onClick={() =>
                      clientApi
                        .patchCalendarSource(s.id, { showOnHub: !(s.showOnHub ?? true) })
                        .then(load)
                        .catch((e) => setMsg(e.message))
                    }
                  >
                    {(s.showOnHub ?? true) ? "On TV ✓" : "Not on TV"}
                  </button>
                ) : null}
                <button
                  type="button"
                  className="text-xs text-stone-500"
                  onClick={() => removeSource(s.id).catch((e) => setMsg(e.message))}
                >
                  Remove
                </button>
              </span>
              {s.type === "GOOGLE" ? (
                <div className="w-full">
                  <GoogleCalendarPicker sourceId={s.id} onAdded={load} />
                </div>
              ) : null}
              {tests[s.id] && tests[s.id] !== "busy" ? (
                (() => {
                  const r = tests[s.id] as Awaited<ReturnType<typeof clientApi.testCalendar>>;
                  return (
                    <div className="mt-2 w-full rounded-lg border border-stone-800 p-3 text-xs">
                      <p className={r.ok ? "font-medium text-emerald-400" : "font-medium text-rose-400"}>
                        {r.ok ? "✓ " : "✗ "}
                        {r.headline}
                      </p>
                      <ul className="mt-1 space-y-0.5 text-stone-400">
                        {r.lines.map((l, i) => (
                          <li key={i}>{l}</li>
                        ))}
                      </ul>
                      {r.hint ? <p className="mt-1 text-amber-300">{r.hint}</p> : null}
                      {r.upcoming.length > 0 ? (
                        <div className="mt-2">
                          <p className="text-stone-400">Next up in this calendar:</p>
                          <ul className="mt-0.5 text-stone-200">
                            {r.upcoming.map((u, i) => (
                              <li key={i}>
                                {u.when} · {u.title}
                              </li>
                            ))}
                          </ul>
                        </div>
                      ) : null}
                    </div>
                  );
                })()
              ) : null}
            </li>
          ))}
        </ul>
        <div className="mt-4 flex flex-wrap gap-2">
          {googleEnabled ? (
            <a
              href="/api/calendar/google/connect"
              className="rounded-lg bg-amber-500 px-3 py-2 text-sm font-medium text-stone-950"
            >
              Connect Google
            </a>
          ) : (
            <p className="text-xs text-stone-500">
              Add each Google calendar with its secret iCal link below (Google sign-in isn&apos;t set up on this server).
            </p>
          )}
        </div>
        <div className="mt-4 space-y-2 border-t border-stone-800 pt-4">
          <p className="text-xs text-stone-500">
            ICS / iCal URL (iCloud, Outlook published calendar, etc.)
          </p>
          <p className="text-xs text-stone-500">
            Google Calendar: open Settings on a computer, pick the calendar, Integrate calendar, and copy
            &quot;Secret address in iCal format&quot;. webcal:// links work too.
          </p>
          <input
            className="w-full rounded-lg border border-stone-700 bg-stone-900 px-3 py-2 text-sm"
            placeholder="Label"
            value={icsLabel}
            onChange={(e) => setIcsLabel(e.target.value)}
          />
          <input
            className="w-full rounded-lg border border-stone-700 bg-stone-900 px-3 py-2 text-sm"
            placeholder="https://…"
            value={icsUrl}
            onChange={(e) => setIcsUrl(e.target.value)}
          />
          <VisibilityToggle value={icsVisibility} onChange={setIcsVisibility} compact />
          <button
            type="button"
            className="w-full rounded-xl border border-amber-500/50 py-2 text-sm"
            onClick={() => addIcs().catch((e) => setMsg(e.message))}
          >
            Add ICS subscription
          </button>
        </div>
        <Link href="/tv-hub/school-calendar" className="mt-3 block w-full rounded-xl border border-amber-500/50 py-2 text-center text-sm">
          Add a school calendar from a PDF
        </Link>
      </section>

      <section className="mb-6">
        <h2 className="mb-2 text-sm font-medium text-stone-400">Events</h2>
        <ul className="space-y-2">
          {events.map((ev) => (
            <li key={ev.id} className="rounded-xl border border-stone-800 bg-stone-900/50 p-3 text-sm">
              <div className="flex justify-between gap-2">
                <span className="text-amber-400/90">{ev.timeLabel}</span>
                {ev.visibility === "PRIVATE" ? <span className="text-xs">🔒</span> : null}
              </div>
              <p className="font-medium">{ev.title}</p>
              {ev.location ? <p className="text-xs text-stone-500">{ev.location}</p> : null}
              <p className="text-[10px] text-stone-600">
                {ev.sourceLabel} · {ev.ownerName}
              </p>
            </li>
          ))}
        </ul>
        {events.length === 0 ? (
          <p className="text-sm text-stone-500">No events today — connect a calendar above.</p>
        ) : null}
      </section>

      <section>
        <h2 className="mb-2 text-sm font-medium text-stone-400">Tasks</h2>
        <ul className="space-y-2">
          {todos.map((t) => (
            <li key={t.id} className="flex items-center justify-between gap-2 rounded-xl border border-stone-800 bg-stone-900/40 p-3 text-sm">
              <span className={t.done ? "text-stone-500 line-through" : ""}>{t.title}</span>
              <QuickPrintButton
                compact
                preview={{ kind: "item", itemId: t.id, label: t.title }}
                source={{ sourceItemId: t.id }}
              />
            </li>
          ))}
        </ul>
        {todos.length === 0 ? (
          <p className="text-sm text-stone-500">No open tasks for today.</p>
        ) : null}
      </section>
    </div>
  );
}