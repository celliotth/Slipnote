"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { clientApi } from "@/lib/client-api";

type Upcoming = Awaited<ReturnType<typeof clientApi.upcomingEvents>>;

const parse = (iso: string) => new Date(`${iso}T12:00:00`);

/**
 * A small two-week calendar: tap a day to see what is on it. `onPick` tells the page which day is
 * picked (null = back to today) so the slip beside it can follow.
 */
export function ComingUp({
  picked: pickedProp,
  onPick,
}: { picked?: string | null; onPick?: (date: string | null) => void } = {}) {
  const [data, setData] = useState<Upcoming | null>(null);
  const [ownPick, setOwnPick] = useState<string | null>(null);
  const picked = onPick ? (pickedProp ?? null) : ownPick;
  // Always pass the date that was tapped: if the page stays open past midnight, the first cell is
  // yesterday, and "null" (today) would show a different day from the one highlighted.
  const setPicked = (date: string) => {
    if (onPick) onPick(date);
    else setOwnPick(date);
  };

  useEffect(() => {
    clientApi.upcomingEvents().then(setData).catch(() => setData(null));
  }, []);

  if (!data) return null;
  if (!data.hasCalendars) {
    return (
      <section className="mt-8" aria-label="Coming up">
        <h2 className="text-[17px] font-semibold">Coming up</h2>
        <p className="mt-1 text-sm text-[var(--muted)]">
          <Link href="/today" className="text-[var(--accent)] underline">Add a calendar</Link> to see what is coming up here.
        </p>
      </section>
    );
  }

  const selected = data.days.find((d) => d.date === (picked ?? data.days[0]!.date)) ?? data.days[0]!;
  const lead = parse(data.days[0]!.date).getDay();
  const cells: (Upcoming["days"][number] | null)[] = [...Array<null>(lead).fill(null), ...data.days];
  const heading = (iso: string, i: number) =>
    i === 0 ? "Today" : parse(iso).toLocaleDateString(undefined, { weekday: "long", month: "short", day: "numeric" });

  return (
    <section className="mt-8" aria-label="Coming up">
      <h2 className="mb-2 text-[17px] font-semibold">Coming up</h2>
      <div className="grid grid-cols-7 gap-1 text-center text-[11px] text-[var(--muted)]">
        {["S", "M", "T", "W", "T", "F", "S"].map((d, i) => (
          <span key={i}>{d}</span>
        ))}
      </div>
      <div className="mt-1 grid grid-cols-7 gap-1">
        {cells.map((d, i) =>
          d ? (
            <button
              key={d.date}
              type="button"
              onClick={() => setPicked(d.date)}
              aria-pressed={selected.date === d.date}
              aria-label={`${parse(d.date).toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" })}, ${d.events.length} events`}
              className={`flex h-11 flex-col items-center justify-center rounded-lg border text-sm outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] ${
                selected.date === d.date ? "border-[var(--accent)] bg-[var(--surface)]" : "border-[var(--line)]"
              }`}
            >
              <span>{parse(d.date).getDate()}</span>
              <span className={`h-1.5 w-1.5 rounded-full ${d.events.length ? "bg-[var(--accent)]" : "bg-transparent"}`} />
            </button>
          ) : (
            <span key={`pad-${i}`} />
          ),
        )}
      </div>
      <div className="mt-3">
        <p className="text-xs font-medium text-[var(--muted)]">
          {heading(selected.date, data.days.indexOf(selected))}
        </p>
        {selected.events.length === 0 ? (
          <p className="mt-1 text-sm text-[var(--muted)]">Nothing scheduled.</p>
        ) : (
          <ul className="mt-1 divide-y divide-[var(--line)]">
            {selected.events.map((e) => (
              <li key={e.id} className="flex items-baseline gap-3 py-2 text-[15px]">
                <span className="w-24 shrink-0 text-xs text-[var(--muted)]">{e.timeLabel}</span>
                <span className="min-w-0 flex-1">
                  {e.title}
                  {e.location ? <span className="block text-xs text-[var(--muted)]">{e.location}</span> : null}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
