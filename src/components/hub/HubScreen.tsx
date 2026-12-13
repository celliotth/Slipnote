"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  inPhotoBreak,
  isQuietTime,
  nightClockPosition,
  pixelShiftOffset,
  sidesSwapped,
} from "@/lib/hub/screen-care";

interface HubEvent {
  id: string;
  title: string;
  location: string | null;
  startAt: string;
  endAt: string;
  allDay: boolean;
  timeLabel: string;
  calendar: string;
  color: string;
}
interface HubDay {
  date: string;
  label: string;
  events: HubEvent[];
}
interface HubData {
  build: string;
  reloadVersion: number;
  timeZone: string;
  household: string;
  settings: {
    showPhotos: boolean;
    showWeather: boolean;
    showCalendar: boolean;
    showTodos: boolean;
    showChores: boolean;
    photoSeconds: number;
    photoFit: "cover" | "contain";
    pixelShift: boolean;
    swapHours: number;
    photoBreakMinutes: number;
    quietStart: string;
    quietEnd: string;
    quietMode: "clock" | "black";
  };
  weather: {
    place: string | null;
    now: { tempF: number; label: string; icon: string };
    today: { highF: number; lowF: number; rainChance: number | null };
    hours: { time: string; tempF: number; icon: string; rainChance: number | null }[];
    days: { date: string; highF: number; lowF: number; icon: string; rainChance: number | null }[];
  } | null;
  weatherMissing: boolean;
  calendar: { days: HubDay[]; calendars: { name: string; color: string }[] } | null;
  todos: { id: string; title: string; overdue: boolean }[];
  chores: { name: string; chores: { id: string; title: string; done: boolean }[] }[];
  photos: { id: string; name: string }[];
}

const POLL_MS = 60_000;

/** Clock parts in the household's time zone. */
function useClock(timeZone: string | undefined) {
  // Starts empty: the page is prerendered, and the time is only known in the browser.
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    const first = setTimeout(() => setNow(new Date()), 0);
    const t = setInterval(() => setNow(new Date()), 10_000);
    return () => {
      clearTimeout(first);
      clearInterval(t);
    };
  }, []);
  return useMemo(() => {
    if (!now) return null;
    const tz = timeZone || undefined;
    const time = new Intl.DateTimeFormat("en-US", { timeZone: tz, hour: "numeric", minute: "2-digit" })
      .format(now)
      .replace(/\s?[AP]M$/, "");
    const ampm = new Intl.DateTimeFormat("en-US", { timeZone: tz, hour: "numeric" }).format(now).slice(-2);
    const date = new Intl.DateTimeFormat("en-US", { timeZone: tz, weekday: "long", month: "long", day: "numeric" }).format(now);
    const parts = Object.fromEntries(
      new Intl.DateTimeFormat("en-US", { timeZone: tz, hour: "2-digit", minute: "2-digit", hour12: false })
        .formatToParts(now)
        .map((p) => [p.type, p.value]),
    ) as Record<string, string>;
    const hour = Number(parts.hour === "24" ? "0" : parts.hour);
    const minute = Number(parts.minute);
    return { now, time, ampm, date, minuteOfDay: hour * 60 + minute, minuteOfHour: minute };
  }, [now, timeZone]);
}

function shuffle<T>(list: T[]): T[] {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

/** Two stacked layers that cross-fade: cheap enough for an older Raspberry Pi. */
function Slideshow({
  photos,
  seconds,
  fit,
  photoUrl,
}: {
  photos: { id: string }[];
  seconds: number;
  fit: "cover" | "contain";
  photoUrl: (id: string) => string;
}) {
  const key = photos.map((p) => p.id).join(",");
  const order = useMemo(() => shuffle(photos.map((p) => p.id)), [key]); // eslint-disable-line react-hooks/exhaustive-deps
  const [index, setIndex] = useState(0);
  const [layers, setLayers] = useState<{ a: string | null; b: string | null; showA: boolean }>({ a: null, b: null, showA: true });

  useEffect(() => {
    if (!order.length) return;
    const t = setInterval(() => setIndex((i) => i + 1), Math.max(5, seconds) * 1000);
    return () => clearInterval(t);
  }, [order.length, seconds]);

  useEffect(() => {
    if (!order.length) return;
    const id = order[index % order.length]!;
    const url = photoUrl(id);
    const img = new Image();
    let cancelled = false;
    img.onload = () => {
      if (cancelled) return;
      setLayers((cur) => (cur.showA ? { ...cur, b: url, showA: false } : { ...cur, a: url, showA: true }));
    };
    img.onerror = () => {
      if (!cancelled) setIndex((i) => i + 1);
    };
    img.src = url;
    // Warm the next photo so the fade never waits on the network.
    const next = new Image();
    next.src = photoUrl(order[(index + 1) % order.length]!);
    return () => {
      cancelled = true;
    };
  }, [index, order, photoUrl]);

  if (!order.length) return null;
  const layer = (url: string | null, visible: boolean) =>
    url ? (
      <div
        className="absolute inset-0 bg-black transition-opacity duration-[1500ms] ease-in-out"
        style={{ opacity: visible ? 1 : 0 }}
      >
        {/* A plain <img>: next/image would re-encode photos the server already sized for the TV. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={url} alt="" className={`absolute inset-0 h-full w-full ${fit === "contain" ? "object-contain" : "object-cover"}`} />
      </div>
    ) : null;
  return (
    <div className="absolute inset-0 overflow-hidden bg-black">
      {layer(layers.a, layers.showA)}
      {layer(layers.b, !layers.showA)}
    </div>
  );
}

function EventLine({ ev, big }: { ev: HubEvent; big?: boolean }) {
  return (
    <li className="flex min-w-0 items-stretch gap-[0.6vw]">
      <span className="w-[0.35vw] shrink-0 rounded-full" style={{ background: ev.color }} />
      <span className="min-w-0">
        <span className={`block truncate font-medium ${big ? "text-[1.55vw]" : "text-[1.05vw]"}`}>{ev.title}</span>
        <span className={`block truncate text-stone-400 ${big ? "text-[1.1vw]" : "text-[0.85vw]"}`}>
          {ev.timeLabel}
          {big && ev.location ? ` · ${ev.location}` : ""}
        </span>
      </span>
    </li>
  );
}

export function HubScreen({ token }: { token: string | null }) {
  const [data, setData] = useState<HubData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const first = useRef<{ build: string; reloadVersion: number } | null>(null);
  const q = token ? `?display=${encodeURIComponent(token)}` : "";

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/hub/data${q}`, { cache: "no-store", credentials: "include" });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(body.error ?? "SlipNote isn't answering");
        return;
      }
      const d = body as HubData;
      // A new SlipNote version, or the Reload TV button: start fresh.
      if (first.current && (first.current.build !== d.build || first.current.reloadVersion !== d.reloadVersion)) {
        window.location.reload();
        return;
      }
      first.current ??= { build: d.build, reloadVersion: d.reloadVersion };
      setData(d);
      setError(null);
    } catch {
      // Keep showing what we have; the next poll tries again.
      setError((e) => e ?? null);
    }
  }, [q]);

  useEffect(() => {
    const first = setTimeout(() => void load(), 0);
    const t = setInterval(() => void load(), POLL_MS);
    return () => {
      clearTimeout(first);
      clearInterval(t);
    };
  }, [load]);

  // Keep the screen awake where the browser allows it (tablets, laptops).
  useEffect(() => {
    let lock: { release: () => Promise<void> } | null = null;
    const nav = navigator as Navigator & { wakeLock?: { request: (t: "screen") => Promise<{ release: () => Promise<void> }> } };
    const ask = () => nav.wakeLock?.request("screen").then((l) => (lock = l)).catch(() => undefined);
    void ask();
    const again = () => document.visibilityState === "visible" && void ask();
    document.addEventListener("visibilitychange", again);
    return () => {
      document.removeEventListener("visibilitychange", again);
      void lock?.release().catch(() => undefined);
    };
  }, []);

  const clock = useClock(data?.timeZone);
  const photoUrl = useCallback((id: string) => `/api/hub/photo/${encodeURIComponent(id)}${q}`, [q]);

  if (!data || !clock) {
    return (
      <div className="fixed inset-0 z-[1000] flex items-center justify-center bg-black text-center text-stone-400">
        <div>
          <p className="text-[3vw] font-light text-stone-200">{clock?.time ?? ""}</p>
          <p className="mt-[1vw] text-[1.2vw]">{error ?? "Loading SlipNote…"}</p>
        </div>
      </div>
    );
  }

  const s = data.settings;
  const epoch = clock.now.getTime();
  const quiet = isQuietTime(clock.minuteOfDay, s.quietStart, s.quietEnd);
  const hasPhotos = s.showPhotos && data.photos.length > 0;
  const photoBreak = hasPhotos && inPhotoBreak(clock.minuteOfHour, s.photoBreakMinutes);
  const swapped = sidesSwapped(epoch, s.swapHours);
  const shift = s.pixelShift ? pixelShiftOffset(epoch) : { x: 0, y: 0 };
  const shiftStyle = { transform: `translate(${shift.x}px, ${shift.y}px)`, transition: "transform 2s ease-in-out" };

  if (quiet) {
    if (s.quietMode === "black") return <div className="fixed inset-0 z-[1000] cursor-none bg-black" />;
    const pos = nightClockPosition(epoch);
    return (
      <div className="fixed inset-0 z-[1000] cursor-none bg-black">
        <div className="absolute text-stone-600" style={{ left: `${pos.left}%`, top: `${pos.top}%` }}>
          <p className="text-[3vw] font-extralight tabular-nums">{clock.time}</p>
        </div>
      </div>
    );
  }

  const days = data.calendar?.days ?? [];
  const today = days[0];
  // Today's events still to come (and all-day ones). Finished ones drop off; the week strip shows later days.
  const todayLeft = (today?.events ?? []).filter((e) => e.allDay || new Date(e.endAt).getTime() > epoch);
  const week = days.slice(1);
  const forecastFor = (date: string) => data.weather?.days.find((d) => d.date === date);

  const clockBlock = (
    <div>
      <p className="text-[7vw] font-extralight leading-none tracking-tight tabular-nums">
        {clock.time}
        <span className="ml-[0.5vw] text-[2vw] font-light text-stone-400">{clock.ampm}</span>
      </p>
      <p className="mt-[0.6vw] text-[1.7vw] font-light text-stone-300">{clock.date}</p>
    </div>
  );

  const weatherBlock = data.weather ? (
    <div className="text-right">
      <p className="text-[4.2vw] font-extralight leading-none">
        <span className="mr-[0.6vw] align-middle text-[3.2vw]">{data.weather.now.icon}</span>
        {data.weather.now.tempF}°
      </p>
      <p className="mt-[0.4vw] text-[1.15vw] text-stone-300">
        {data.weather.now.label} · H {data.weather.today.highF}° L {data.weather.today.lowF}°
        {data.weather.today.rainChance != null && data.weather.today.rainChance >= 20 ? ` · ${data.weather.today.rainChance}% rain` : ""}
      </p>
      <div className="mt-[0.6vw] flex justify-end gap-[1.2vw] text-[0.95vw] text-stone-400">
        {data.weather.hours.map((h) => (
          <span key={h.time} className="text-center">
            <span className="block">{Number(h.time.slice(11, 13)) % 12 || 12}{Number(h.time.slice(11, 13)) < 12 ? "a" : "p"}</span>
            <span className="block text-[1.2vw]">{h.icon}</span>
            <span className="block text-stone-200">{h.tempF}°</span>
          </span>
        ))}
      </div>
    </div>
  ) : data.weatherMissing ? (
    <p className="max-w-[14vw] text-right text-[0.9vw] text-stone-500">Add your address in Settings to see the weather.</p>
  ) : null;

  const agenda = s.showCalendar ? (
    <section className="min-h-0 flex-1 overflow-hidden">
      <h2 className="mb-[0.6vw] text-[1vw] font-medium uppercase tracking-[0.2em] text-amber-400/90">Today</h2>
      {todayLeft.length === 0 ? (
        <p className="text-[1.3vw] text-stone-400">{today?.events.length ? "That's everything for today." : "Nothing on the calendar today."}</p>
      ) : (
        <ul className="space-y-[0.8vw]">
          {todayLeft.slice(0, 5).map((ev) => (
            <EventLine key={ev.id} ev={ev} big />
          ))}
          {todayLeft.length > 5 ? <li className="text-[1vw] text-stone-500">+{todayLeft.length - 5} more today</li> : null}
        </ul>
      )}
    </section>
  ) : null;

  const lists =
    (s.showTodos && data.todos.length > 0) || (s.showChores && data.chores.length > 0) ? (
      <section className="grid shrink-0 grid-cols-2 gap-[1.5vw] border-t border-white/10 pt-[1vw] text-[1.05vw]">
        {s.showTodos && data.todos.length > 0 ? (
          <div className="min-w-0">
            <h2 className="mb-[0.4vw] text-[0.9vw] font-medium uppercase tracking-[0.2em] text-stone-500">To do</h2>
            <ul className="space-y-[0.25vw]">
              {data.todos.slice(0, 5).map((t) => (
                <li key={t.id} className={`truncate ${t.overdue ? "text-rose-300" : ""}`}>
                  ○ {t.title}
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        {s.showChores && data.chores.length > 0 ? (
          <div className="min-w-0">
            <h2 className="mb-[0.4vw] text-[0.9vw] font-medium uppercase tracking-[0.2em] text-stone-500">Chores</h2>
            <ul className="space-y-[0.25vw]">
              {data.chores.flatMap((k) =>
                k.chores.slice(0, 3).map((c) => (
                  <li key={c.id} className={`truncate ${c.done ? "text-stone-500 line-through" : ""}`}>
                    {c.done ? "✓" : "○"} {k.name}: {c.title}
                  </li>
                )),
              ).slice(0, 5)}
            </ul>
          </div>
        ) : null}
      </section>
    ) : null;

  const infoPanel = (
    <div className="flex h-full min-w-0 flex-col gap-[1.6vw] p-[2vw]">
      <div className="flex items-start justify-between gap-[2vw]">
        {clockBlock}
        {s.showWeather ? weatherBlock : null}
      </div>
      {agenda}
      {lists}
    </div>
  );

  const weekStrip =
    s.showCalendar && week.length > 0 ? (
      <div className="grid h-full gap-px bg-white/10" style={{ gridTemplateColumns: `repeat(${week.length}, minmax(0, 1fr))` }}>
        {week.map((d) => {
          const f = forecastFor(d.date);
          return (
            <div key={d.date} className="min-w-0 overflow-hidden bg-[#0b0a09] px-[0.8vw] py-[0.7vw]">
              <div className="mb-[0.4vw] flex items-baseline justify-between gap-[0.4vw]">
                <span className="truncate text-[1.05vw] font-medium text-stone-200">{d.label}</span>
                {f ? (
                  <span className="shrink-0 text-[0.9vw] text-stone-400">
                    {f.icon} {f.highF}°/{f.lowF}°
                  </span>
                ) : null}
              </div>
              <ul className="space-y-[0.45vw]">
                {d.events.slice(0, 4).map((ev) => (
                  <EventLine key={ev.id} ev={ev} />
                ))}
                {d.events.length > 4 ? <li className="text-[0.85vw] text-stone-500">+{d.events.length - 4} more</li> : null}
              </ul>
            </div>
          );
        })}
      </div>
    ) : null;

  if (photoBreak) {
    return (
      <div className="fixed inset-0 z-[1000] cursor-none bg-black text-stone-100">
        <Slideshow photos={data.photos} seconds={s.photoSeconds} fit={s.photoFit} photoUrl={photoUrl} />
        <div className="absolute bottom-[3vw] right-[3vw] text-right [text-shadow:0_2px_12px_rgba(0,0,0,0.8)]" style={shiftStyle}>
          <p className="text-[4vw] font-extralight leading-none tabular-nums">{clock.time}</p>
          <p className="text-[1.3vw] font-light">{clock.date}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-[1000] cursor-none overflow-hidden bg-[#0b0a09] text-stone-100 select-none">
      <div className="absolute inset-[0.5vw] flex flex-col" style={shiftStyle}>
        <div className={`flex min-h-0 flex-1 ${swapped ? "flex-row-reverse" : "flex-row"}`}>
          {hasPhotos ? (
            <div className="relative h-full w-[56%] shrink-0 overflow-hidden rounded-[0.6vw]">
              <Slideshow photos={data.photos} seconds={s.photoSeconds} fit={s.photoFit} photoUrl={photoUrl} />
            </div>
          ) : null}
          <div className="min-w-0 flex-1">{infoPanel}</div>
        </div>
        {weekStrip ? <div className="mt-[0.5vw] h-[27%] shrink-0 overflow-hidden rounded-[0.6vw]">{weekStrip}</div> : null}
      </div>
      {!token ? (
        <p className="absolute left-1/2 top-[0.6vw] -translate-x-1/2 rounded-full bg-amber-500/90 px-[1vw] py-[0.2vw] text-[0.8vw] font-medium text-stone-950">
          Preview. Add your TV in Settings, TV hub.
        </p>
      ) : null}
      {error ? (
        <p className="absolute bottom-[0.6vw] left-1/2 -translate-x-1/2 text-[0.8vw] text-rose-300/80">{error}</p>
      ) : null}
    </div>
  );
}
