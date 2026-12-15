"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { guideCard as card } from "@/components/hub/GuideParts";
import { clientApi, setCsrfToken, type SchoolPdfWire } from "@/lib/client-api";

const button = "rounded-lg bg-amber-500 px-4 py-2 text-sm font-medium text-stone-950 disabled:opacity-50";
const LIST_GROUP = "Dates and holidays";

type Found = SchoolPdfWire["events"][number] & { key: string };

const WEEKDAY = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTH = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
function day(date: string, withWeekday = true) {
  const d = new Date(`${date}T12:00:00Z`);
  return `${withWeekday ? `${WEEKDAY[d.getUTCDay()]} ` : ""}${MONTH[d.getUTCMonth()]} ${d.getUTCDate()}`;
}
const when = (e: { start: string; end: string }) => (e.start === e.end ? day(e.start) : `${day(e.start)} – ${day(e.end)}`);

/** A school year like "2026-27" from the dates found, for the calendar's name. */
function yearName(events: { start: string }[]) {
  const first = events.map((e) => e.start).sort()[0];
  if (!first) return "";
  const y = Number(first.slice(0, 4));
  const m = Number(first.slice(5, 7));
  const start = m >= 7 ? y : y - 1;
  return ` ${start}-${String(start + 1).slice(2)}`;
}

export default function SchoolCalendarPage() {
  const [found, setFound] = useState<SchoolPdfWire | null>(null);
  const [events, setEvents] = useState<Found[]>([]);
  const [off, setOff] = useState<Set<string>>(new Set());
  const [label, setLabel] = useState("School calendar");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [saved, setSaved] = useState<{ label: string; count: number } | null>(null);
  const [link, setLink] = useState("");

  useEffect(() => {
    clientApi
      .me()
      .then((me) => {
        if (me.csrfToken) setCsrfToken(me.csrfToken);
      })
      .catch(() => {
        window.location.href = "/login";
      });
  }, []);

  const groups = useMemo(() => {
    const out = new Map<string, Found[]>();
    // The list first, then the legend in the order it was found.
    out.set(LIST_GROUP, []);
    for (const l of found?.legend ?? []) out.set(l.label, []);
    for (const e of events) {
      if (!out.has(e.group)) out.set(e.group, []);
      out.get(e.group)!.push(e);
    }
    return [...out].filter(([, list]) => list.length > 0);
  }, [events, found]);

  async function read(file: File | string) {
    setMsg(null);
    setSaved(null);
    setBusy(true);
    try {
      const r = await clientApi.readSchoolPdf(file);
      setFound(r);
      const list = r.events.map((e, i) => ({ ...e, key: `${i}` }));
      setEvents(list);
      setOff(new Set());
      setLabel(`School calendar${yearName(list)}`);
      if (!list.length) setMsg({ ok: false, text: r.notes[0] ?? "No dates were found in that PDF." });
    } catch (e) {
      setFound(null);
      setEvents([]);
      setMsg({ ok: false, text: e instanceof Error ? e.message : "Couldn't read that PDF." });
    } finally {
      setBusy(false);
    }
  }

  const keep = events.filter((e) => !off.has(e.key));

  async function save() {
    setBusy(true);
    setMsg(null);
    try {
      const r = await clientApi.saveSchoolPdf(
        label.trim() || "School calendar",
        keep.map(({ start, end, title }) => ({ start, end, title })),
      );
      setSaved({ label: r.source.label, count: r.count });
      setFound(null);
      setEvents([]);
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : "Couldn't add the calendar." });
    } finally {
      setBusy(false);
    }
  }

  const toggle = (keys: string[], on: boolean) =>
    setOff((cur) => {
      const next = new Set(cur);
      for (const k of keys) {
        if (on) next.delete(k);
        else next.add(k);
      }
      return next;
    });

  return (
    <div className="mx-auto min-h-dvh max-w-md px-5 pb-28 pt-10 md:max-w-2xl md:px-10 md:pt-14">
      <Link href="/tv-hub" className="text-sm text-amber-400">
        ← TV hub
      </Link>
      <h1 className="mt-2 text-[28px] font-semibold tracking-tight">Add a school calendar</h1>
      <p className="mt-1 text-[15px] text-[var(--muted)]">
        Upload the school&rsquo;s year calendar PDF (the one parents get). SlipNote reads the list of dates and holidays and the coloured days on the
        month pages, using the legend (No School, Early Release, and so on). You check the list before anything is added. The file stays on your
        SlipNote server.
      </p>

      <label className={`${card} mt-6 block cursor-pointer text-center`}>
        <span className="block text-[15px] font-medium">{busy && !found ? "Reading…" : "Choose the PDF"}</span>
        <span className="mt-1 block text-xs text-[var(--muted)]">A PDF made from the school&rsquo;s website or a Google Sheet works best. Scans and photos can&rsquo;t be read.</span>
        <input
          type="file"
          accept="application/pdf,.pdf"
          className="sr-only"
          disabled={busy}
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (f) void read(f);
          }}
        />
      </label>

      <form
        className="mt-3 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (link.trim()) void read(link.trim());
        }}
      >
        <input
          className="min-w-0 flex-1 rounded-lg border border-[var(--line)] bg-[var(--background)] px-3 py-2 text-sm"
          placeholder="…or paste a link to the PDF (https://…)"
          inputMode="url"
          value={link}
          onChange={(e) => setLink(e.target.value)}
        />
        <button type="submit" className={button} disabled={busy || !link.trim()}>
          Read link
        </button>
      </form>

      {msg ? (
        <p className={`mt-4 rounded-xl px-4 py-3 text-sm ${msg.ok ? "bg-emerald-500/15 text-emerald-200" : "bg-rose-500/15 text-rose-200"}`}>{msg.text}</p>
      ) : null}

      {saved ? (
        <div className={`${card} mt-4`}>
          <p className="text-[15px] font-medium">
            Added {saved.count} event{saved.count === 1 ? "" : "s"} to &ldquo;{saved.label}&rdquo;.
          </p>
          <p className="mt-1 text-sm text-[var(--muted)]">
            The TV shows them within a minute. It&rsquo;s marked as the school calendar, so No School and Early Release days get a badge. Change its colour
            or hide it in the Calendars card; to replace it next year, remove it under Today &gt; Calendars and upload the new PDF.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Link href="/tv-hub" className={button}>
              Back to TV hub
            </Link>
            <Link href="/today" className="rounded-lg border border-[var(--line)] px-4 py-2 text-sm">
              Manage all calendars
            </Link>
          </div>
        </div>
      ) : null}

      {found && events.length ? (
        <>
          {found.legend.length ? <p className="mt-4 text-sm text-[var(--muted)]">Legend found: {found.legend.map((l) => l.label).join(" · ")}</p> : null}
          <div className="mt-4 space-y-3">
            {groups.map(([name, list]) => {
              const keys = list.map((e) => e.key);
              const onCount = keys.filter((k) => !off.has(k)).length;
              const swatch = found.legend.find((l) => l.label === name);
              return (
                <details key={name} className={card} open={name === LIST_GROUP}>
                  <summary className="flex cursor-pointer list-none items-center gap-3">
                    <input
                      type="checkbox"
                      aria-label={`Add all of ${name}`}
                      checked={onCount === keys.length}
                      ref={(el) => {
                        if (el) el.indeterminate = onCount > 0 && onCount < keys.length;
                      }}
                      onChange={(e) => toggle(keys, e.target.checked)}
                      onClick={(e) => e.stopPropagation()}
                      className="h-5 w-5 accent-amber-500"
                    />
                    {swatch ? (
                      <span
                        aria-hidden
                        className="h-4 w-6 shrink-0 rounded-sm"
                        style={{ background: swatch.fill ?? "transparent", boxShadow: swatch.outline ? `inset 0 0 0 2px ${swatch.outline}` : undefined }}
                      />
                    ) : null}
                    <span className="min-w-0 flex-1">
                      <span className="block text-[15px] font-medium">{name}</span>
                      <span className="block text-xs text-[var(--muted)]">
                        {onCount} of {list.length} will be added{name === LIST_GROUP ? "" : " (coloured days on the month pages)"}
                      </span>
                    </span>
                    <span className="text-xs text-[var(--muted)]">Show</span>
                  </summary>
                  <ul className="mt-3 divide-y divide-[var(--line)] text-sm">
                    {list.map((e) => (
                      <li key={e.key}>
                        <label className="flex items-start gap-3 py-2">
                          <input
                            type="checkbox"
                            checked={!off.has(e.key)}
                            onChange={(ev) => toggle([e.key], ev.target.checked)}
                            className="mt-0.5 h-4 w-4 shrink-0 accent-amber-500"
                          />
                          <span className="w-36 shrink-0 tabular-nums text-[var(--muted)]">{when(e)}</span>
                          <span className="min-w-0 flex-1">{e.title}</span>
                        </label>
                      </li>
                    ))}
                  </ul>
                </details>
              );
            })}
          </div>

          <div className={`${card} mt-4`}>
            <label className="block text-sm">
              Calendar name
              <input
                className="mt-1 w-full rounded-lg border border-[var(--line)] bg-[var(--background)] px-3 py-2 text-sm"
                value={label}
                maxLength={80}
                onChange={(e) => setLabel(e.target.value)}
              />
            </label>
            <button type="button" className={`${button} mt-3`} disabled={busy || keep.length === 0} onClick={() => void save()}>
              {busy ? "Adding…" : `Add ${keep.length} event${keep.length === 1 ? "" : "s"}`}
            </button>
          </div>
        </>
      ) : null}
    </div>
  );
}
