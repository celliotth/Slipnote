"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  inPhotoBreak,
  isQuietTime,
  minutesSinceQuietEnd,
  nightClockPosition,
  pixelShiftOffset,
  layoutDrift,
  DRIFT_SCALE,
  sidesSwapped,
  rowSpot,
  wifiSpot,
} from "@/lib/hub/screen-care";
import { forgetSavedScreen } from "@/lib/hub/saved-screen";
import { CameraLayer, rowTileWidth, tileWidthVmin, type HubCamera, type HubDoorbell, type HubSecurityCam, type TileSize } from "./CameraLayer";
import { Slideshow } from "./Slideshow";
import { MotionEmoji, Screensaver, usePresence, type ScreensaverEffect, type ScreensaverStyle } from "./Screensaver";

interface HubEvent {
  id: string;
  title: string;
  location: string | null;
  startAt: string;
  endAt: string;
  allDay: boolean;
  timeLabel: string;
  shortTime: string;
  calendar: string;
  color: string;
  colorSet: boolean;
}
interface HubDay {
  date: string;
  label: string;
  dayOfMonth: number;
  isToday: boolean;
  isPast: boolean;
  events: HubEvent[];
  schoolMeals: { meal: string; items: string }[];
  school: "early" | "closed" | null;
  dinner: string | null;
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
    showShopping: boolean;
    showDinner: boolean;
    photoSeconds: number;
    layout: "auto" | "portrait" | "landscape";
    style: "classic" | "agenda" | "frame";
    photoFit: "cover" | "contain";
    pixelShift: boolean;
    swapHours: number;
    photoBreakMinutes: number;
    quietStart: string;
    quietEnd: string;
    quietMode: "clock" | "black";
    /** "" = default amber. */
    todayColor?: string;
    calendarTextSize?: "xs" | "small" | "medium" | "large" | "xl";
    cameraSize: TileSize;
    presenceEnabled: boolean;
    presenceIdleMinutes: number;
    screensaverStyle: ScreensaverStyle;
    screensaverEffect: ScreensaverEffect;
  };
  camera: HubCamera | null;
  /** Missing from screens still running an older server. */
  securityCam?: HubSecurityCam | null;
  doorbell: HubDoorbell | null;
  weather: {
    place: string | null;
    now: {
      tempF: number;
      label: string;
      icon: string;
      feelsLikeF: number | null;
      humidity: number | null;
      windMph: number | null;
      windDir: string | null;
      pressureHpa: number | null;
    };
    today: { highF: number; lowF: number; rainChance: number | null; sunset: string | null };
    hours: { time: string; tempF: number; icon: string; rainChance: number | null }[];
    days: { date: string; highF: number; lowF: number; icon: string; rainChance: number | null }[];
  } | null;
  weatherMissing: boolean;
  calendar: { days: HubDay[]; calendars: { name: string; color: string }[] } | null;
  month: { days: HubDay[]; calendars: { name: string; color: string }[] } | null;
  todos: { id: string; title: string; overdue: boolean }[];
  shopping: { id: string; title: string }[];
  chores: { name: string; chores: { id: string; title: string; done: boolean }[] }[];
  photos: { id: string; name: string }[];
  wifi: { ssid: string; svg: string } | null;
}

const POLL_MS = 60_000;
const RELOAD_MS = 15 * 60_000;

/** Clock parts in the household's time zone. */
function useClock(timeZone: string | undefined) {
  // Starts empty: the page is prerendered, and the time is only known in the browser.
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    const first = setTimeout(() => setNow(new Date()), 0);
    // Look every second but only redraw when the minute changes: the clock turns over on time
    // without making an older Pi redraw the whole screen every second.
    const t = setInterval(() => setNow((prev) => {
      const next = new Date();
      return prev && Math.floor(prev.getTime() / 60_000) === Math.floor(next.getTime() / 60_000) ? prev : next;
    }), 1_000);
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

/** True when the screen is taller than it is wide (a TV mounted on its side). */
function usePortrait() {
  const [portrait, setPortrait] = useState(false);
  useEffect(() => {
    const check = () => setPortrait(window.innerHeight > window.innerWidth);
    const first = setTimeout(check, 0);
    window.addEventListener("resize", check);
    return () => {
      clearTimeout(first);
      window.removeEventListener("resize", check);
    };
  }, []);
  return portrait;
}

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const SCHOOL_LABEL = { early: "Early release", closed: "No school" } as const;
const MEAL_ICON = (meal: string) => (/breakfast/i.test(meal) ? "🥞" : "🍎");

// Extra small is two steps below Small (each step is about 29%).
const TEXT_SCALE: Record<string, number> = { xs: 0.6, small: 1, medium: 1.29, large: 1.66, xl: 2.14 };

/** Dark or light text, whichever reads better on this "#rrggbb" colour. */
function inkOn(hex: string): string {
  const n = parseInt(hex.slice(1), 16);
  const lum = 0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255);
  return lum > 150 ? "#0c0a09" : "#fafaf9";
}

/** School day note, school meals and dinner for one day, small for the month grid or big for the list. */
function DayExtras({ d, big, wide }: { d: HubDay; big?: boolean; wide?: boolean }) {
  // On a closed day the school menu just says "No school today": the badge already says so.
  const meals = d.school === "closed" ? d.schoolMeals.filter((m) => !/no\s*school/i.test(m.items)) : d.schoolMeals;
  if (!d.school && !meals.length && !d.dinner) return null;
  // wide: the week strip of a landscape TV, where 1vw is much larger.
  const text = big ? "text-[2.6vw]" : wide ? "text-[0.8vw] leading-[1.25]" : "text-[length:calc(1.55*var(--u,1vw))] leading-[1.25]";
  return (
    <div className={big ? "mb-[1.2vw] space-y-[0.5vw]" : wide ? "mb-[0.4vw] space-y-[0.2vw]" : "mb-[calc(0.8*var(--u,1vw))] space-y-[calc(0.4*var(--u,1vw))]"}>
      {d.school ? (
        <span
          className={`inline-block rounded-full px-[0.8vw] font-semibold ${big ? "text-[2.3vw]" : wide ? "text-[0.75vw]" : "text-[length:calc(1.4*var(--u,1vw))]"} ${
            d.school === "closed" ? "bg-rose-400/90 text-stone-950" : "bg-amber-400/90 text-stone-950"
          }`}
        >
          {SCHOOL_LABEL[d.school]}
        </span>
      ) : null}
      {meals.map((m) => (
        <p key={m.meal} className={`${text} text-stone-300 ${big ? "truncate" : "line-clamp-2"}`}>
          {MEAL_ICON(m.meal)} {big ? `${m.meal}: ` : ""}
          {m.items}
        </p>
      ))}
      {d.dinner ? (
        <p className={`${text} text-stone-200 ${big ? "truncate" : "line-clamp-2"}`}>
          🍽️ {big ? "Dinner: " : ""}
          {d.dinner}
        </p>
      ) : null}
    </div>
  );
}

/**
 * Guest Wi-Fi QR. A sharp black-and-white square is the worst thing for burn-in, so it moves to a
 * new spot along the bottom every ten minutes (on top of the usual pixel nudge).
 */
const WIFI_SPOTS = {
  // Month grid: along the bottom, over the farthest-out week.
  bottom: ["bottom-[1.5%] left-[3%]", "bottom-[1.5%] left-[27%]", "bottom-[1.5%] right-[27%]", "bottom-[1.5%] right-[3%]"],
  // Big print: across the top of the photo, clear of the clock and the checklist.
  top: ["top-[2%] left-[3%]", "top-[2%] left-[30%]", "top-[2%] right-[30%]", "top-[2%] right-[3%]"],
  // Wide TV: over the photo panel (left or right, depending on the side swap).
  wideLeft: ["top-[3%] left-[2%]", "top-[3%] left-[40%]", "top-[45%] left-[2%]", "top-[45%] left-[40%]"],
  wideRight: ["top-[3%] right-[2%]", "top-[3%] right-[40%]", "top-[45%] right-[2%]", "top-[45%] right-[40%]"],
  // Photo frame: down the sides of the photo, between the clock and the card.
  middle: ["top-[17%] left-[3%]", "top-[27%] right-[3%]", "top-[27%] left-[3%]", "top-[17%] right-[3%]"],
};

function WifiBadge({ wifi }: { wifi: { ssid: string; svg: string } }) {
  return (
    <div className="shrink-0 rounded-[1.2vmin] bg-white/90 p-[0.8vmin] text-center text-stone-900 shadow-lg" style={{ width: "min(13vw, 13vh)" }}>
      <div className="[&>svg]:block [&>svg]:h-auto [&>svg]:w-full" dangerouslySetInnerHTML={{ __html: wifi.svg }} />
      <p className="mt-[0.4vmin] truncate text-[1.3vmin] font-semibold leading-tight">Guest Wi-Fi</p>
      <p className="truncate text-[1.1vmin] leading-tight text-stone-600">{wifi.ssid}</p>
    </div>
  );
}

function WifiCard({
  wifi,
  epoch,
  place,
  avoid,
}: {
  wifi: { ssid: string; svg: string };
  epoch: number;
  place: keyof typeof WIFI_SPOTS;
  /** Keep off this side (the cam and door tiles are there). */
  avoid?: "left" | "right";
}) {
  const clear = avoid ? WIFI_SPOTS[place].filter((spot) => !spot.includes(`${avoid}-[`)) : [];
  const spots = clear.length ? clear : WIFI_SPOTS[place];
  return (
    <div className={`absolute z-20 ${spots[wifiSpot(epoch, spots.length)]}`}>
      <WifiBadge wifi={wifi} />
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

/** Just enough of the screen data's shape to draw it; a proxy's error page with status 200 is not. */
function looksLikeHubData(d: unknown): d is HubData {
  const x = d as Partial<HubData> | null;
  return Boolean(
    x &&
      typeof x === "object" &&
      typeof x.build === "string" &&
      typeof x.reloadVersion === "number" &&
      x.settings &&
      typeof x.settings === "object" &&
      Array.isArray(x.todos) &&
      Array.isArray(x.shopping) &&
      x.shopping.every((t) => Boolean(t) && typeof t === "object" && typeof t.id === "string" && typeof t.title === "string") &&
      Array.isArray(x.chores) &&
      Array.isArray(x.photos),
  );
}

export function HubScreen({ token }: { token: string | null }) {
  const [data, setData] = useState<HubData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const first = useRef<{ build: string; reloadVersion: number } | null>(null);
  // Polls can overlap on a slow network: only the newest one may change the screen.
  const latest = useRef(0);
  const failures = useRef(0);
  const q = token ? `?display=${encodeURIComponent(token)}` : "";
  // A real screen says how big it is, so the settings preview can draw the main screen at its own size.
  const sizeQ = useCallback(() => (token ? `&w=${window.innerWidth}&h=${window.innerHeight}` : ""), [token]);

  const load = useCallback(async (isCurrent: () => boolean = () => true) => {
    const mine = ++latest.current;
    const current = () => mine === latest.current && isCurrent();
    try {
      const res = await fetch(`/api/hub/data${q}${sizeQ()}`, { cache: "no-store", credentials: "include" });
      const body = await res.json().catch(() => null);
      if (!current()) return;
      if (!res.ok) {
        // 401/403: this screen was removed or its link is wrong. Stop showing the household's
        // calendar and lists right away instead of leaving the last copy up.
        if (res.status === 401 || res.status === 403) {
          setData(null);
          if (!token) {
            setError("Sign in to SlipNote to see the preview.");
            return;
          }
          // This browser connected itself through /tv and the screen was removed since: start again
          // there, which shows a new code.
          if (forgetSavedScreen(token)) {
            window.location.replace("/tv");
            return;
          }
          setError("This screen isn't connected to SlipNote. To connect it, open SlipNote on your phone: More, TV hub, Set up a new screen.");
          return;
        }
        setError((body as { error?: string } | null)?.error ?? "SlipNote isn't answering");
        return;
      }
      if (!looksLikeHubData(body)) throw new Error("not screen data");
      const d = body;
      // A new SlipNote version, or the Reload TV button: start fresh.
      if (first.current && (first.current.build !== d.build || first.current.reloadVersion !== d.reloadVersion)) {
        window.location.reload();
        return;
      }
      first.current ??= { build: d.build, reloadVersion: d.reloadVersion };
      failures.current = 0;
      setData(d);
      setError(null);
    } catch {
      if (!current()) return;
      // Keep showing what we have; the next poll tries again. Say so if it keeps failing (or never worked).
      failures.current += 1;
      if (failures.current >= 2 || !first.current) setError("Can't reach SlipNote right now. Trying again…");
    }
  }, [q, sizeQ, token]);

  // A real screen starts fresh every 15 minutes, so a stuck page or browser can't stay stuck. It only
  // reloads when SlipNote answers (never into an error page), and not while the doorbell is showing
  // or the screen is in night mode or a photo break.
  useEffect(() => {
    if (!token) return;
    const busy = () => Boolean(document.querySelector("[data-door-alert], [data-hold-reload]"));
    let live = true;
    const t = setInterval(() => {
      if (busy()) return;
      fetch(`/api/hub/data${q}${sizeQ()}`, { cache: "no-store", credentials: "include" })
        .then((r) => {
          // Look again: the doorbell may have rung while SlipNote answered (or this screen closed).
          if (live && r.ok && !busy()) window.location.reload();
        })
        .catch(() => undefined);
    }, RELOAD_MS);
    return () => {
      live = false;
      clearInterval(t);
    };
  }, [q, sizeQ, token]);

  useEffect(() => {
    let live = true;
    const isLive = () => live;
    const first = setTimeout(() => void load(isLive), 0);
    const t = setInterval(() => void load(isLive), POLL_MS);
    return () => {
      live = false;
      clearTimeout(first);
      clearInterval(t);
    };
  }, [load]);

  // Keep the screen awake where the browser allows it (tablets, laptops).
  useEffect(() => {
    type Sentinel = { release: () => Promise<void>; released?: boolean };
    let lock: Sentinel | null = null;
    let asking = false;
    let done = false;
    const nav = navigator as Navigator & { wakeLock?: { request: (t: "screen") => Promise<Sentinel> } };
    const ask = () => {
      // One request at a time, and only when the last lock is gone (the browser drops it when hidden).
      if (asking || done || (lock && !lock.released)) return;
      asking = true;
      void nav.wakeLock
        ?.request("screen")
        .then((l) => {
          // This screen closed while the browser was answering: let the lock go straight away.
          if (done) void l.release().catch(() => undefined);
          else lock = l;
        })
        .catch(() => undefined)
        .finally(() => {
          asking = false;
        });
      if (!nav.wakeLock) asking = false;
    };
    ask();
    const again = () => {
      if (document.visibilityState === "visible") ask();
    };
    document.addEventListener("visibilitychange", again);
    return () => {
      done = true;
      document.removeEventListener("visibilitychange", again);
      void lock?.release().catch(() => undefined);
    };
  }, []);

  const clock = useClock(data?.timeZone);
  // Wake on motion: only on a real screen (not the settings preview), and only when turned on.
  const presence = usePresence(Boolean(token && data?.settings.presenceEnabled));
  const screenIsPortrait = usePortrait();
  const photoUrl = useCallback((id: string) => `/api/hub/photo/${encodeURIComponent(id)}${q}`, [q]);

  // Month grid: never cut a day's events off. Each week is as tall as its busiest day, and the spare room is
  // shared out, so a quiet week stays short and a busy one gets the height it needs (equal rows dropped weeks
  // when only one week was busy). If the weeks still overflow, the text gets a little smaller (to 85%), then
  // one week less shows (down to one); if even one week can't hold a day, the text gets smaller again.
  // Starts again from the full count on new data or a turned screen.
  const monthBox = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState<{ data: HubData; portrait: boolean; epoch: number; weeks: number; shrink: number } | null>(null);
  // Bumped when web fonts finish loading or the window resizes, so the fit is measured again from the full count.
  const [fitEpoch, setFitEpoch] = useState(0);
  useEffect(() => {
    const again = () => setFitEpoch((n) => n + 1);
    void document.fonts?.ready.then(again);
    window.addEventListener("resize", again);
    return () => window.removeEventListener("resize", again);
  }, []);
  const fitNow = fit && fit.data === data && fit.portrait === screenIsPortrait && fit.epoch === fitEpoch ? fit : null;
  const fitWeeks = fitNow?.weeks ?? null;
  const fitShrink = fitNow?.shrink ?? 1;
  // Runs after every render on purpose (fonts and photos change sizes); it only ever removes a week or
  // shrinks the text a step, and both stop at a floor, so it can't loop.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useLayoutEffect(() => {
    const box = monthBox.current;
    if (!box || !data) return;
    const rows = [...box.querySelectorAll<HTMLElement>("[data-week]")];
    if (!rows.length) return;
    // A day is cut off when its content is taller than its week's row.
    const cut = rows.some((r) => [...r.children].some((day) => (day as HTMLElement).scrollHeight > r.clientHeight + 1));
    if (!cut) return;
    const base = { data, portrait: screenIsPortrait, epoch: fitEpoch };
    const step = (x: number) => Math.round(x * 1000) / 1000;
    // First a little smaller text (down to 85%), so more weeks fit; then one week less; then smaller again.
    if (fitShrink > 0.86) setFit({ ...base, weeks: rows.length, shrink: step(Math.max(0.85, fitShrink * 0.95)) });
    else if (rows.length > 1) setFit({ ...base, weeks: rows.length - 1, shrink: fitShrink });
    else if (fitShrink > 0.6) setFit({ ...base, weeks: 1, shrink: step(fitShrink * 0.9) });
  });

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

  // XL calendar text can't fit seven days across a tall TV, so there it shows the Big print list instead
  // of the month grid. A wide TV has the room, so it keeps the month grid.
  const tall = data.settings.layout === "portrait" || (data.settings.layout === "auto" && screenIsPortrait);
  const s =
    data.settings.calendarTextSize === "xl" && data.settings.style === "classic" && tall
      ? { ...data.settings, style: "agenda" as const }
      : data.settings;
  // Month grid text: each size is about 29% bigger than the one before (Small is the original).
  const textScale = TEXT_SCALE[s.calendarTextSize ?? "small"] ?? 1;
  const roomy = textScale <= 1.29;
  const epoch = clock.now.getTime();
  // Wide panel layouts keep their one window on the side opposite the swapped panel.
  const tilesSide: "left" | "right" = sidesSwapped(epoch, s.swapHours) ? "left" : "right";
  // The settings preview (no screen token) never opens the doorbell: each view is a Google session.
  const doorbell = token ? data.doorbell : null;
  const securityCam = data.securityCam ?? null;
  const hasTiles = Boolean(data.camera || securityCam || (doorbell?.alwaysOn ?? false));
  const windows = Number(Boolean(data.camera)) + Number(Boolean(securityCam)) + Number(doorbell?.alwaysOn ?? false);
  // Wide screens: the week strip runs along the bottom, and the corner window sits just above it, in
  // space the info panel keeps free for it, so it never covers a day.
  const wideNow = !(s.layout === "portrait" || (s.layout === "auto" && screenIsPortrait));
  const STRIP = 22;
  const stripShown = s.showCalendar && (data.calendar?.days.length ?? 0) > 1;
  const tileDocked = wideNow && s.style !== "classic" && stripShown && hasTiles;
  // Everything else: cam, door and Wi-Fi QR share one row along the bottom that moves every few minutes.
  const qrInRow = Boolean(data.wifi && !tileDocked && (hasTiles || s.style === "classic"));
  // The month grid keeps clear of the row, so it never covers a day (the grid drops a week instead).
  const rowParts = tileDocked
    ? []
    : [
        data.camera || securityCam ? `${rowTileWidth(s.cameraSize, windows)} * 0.5625` : null,
        doorbell?.alwaysOn ? `${rowTileWidth(s.cameraSize, windows)} * 0.75` : null,
        qrInRow ? "min(13vw, 13vh) + 5vmin" : null,
      ].filter(Boolean);
  const rowReserve = rowParts.length ? `calc(max(${rowParts.map((x) => `calc(${x})`).join(", ")}) + 2.5vh + 1.6vmin)` : undefined;
  const tileHeight = `calc(${tileWidthVmin(s.cameraSize)}vmin * ${doorbell?.alwaysOn ? 0.75 : 0.5625})`;
  // Someone seen by the camera, or a tap, in the last 2 minutes: the hourly photo break gives way to the
  // calendar, so waving at the screen during the break brings the calendar back.
  const someoneHere = Boolean(token) && s.presenceEnabled && presence.lastMotion > 0 && epoch - presence.lastMotion < 2 * 60_000;
  const content = (() => {
    const wifiCard = (place: keyof typeof WIFI_SPOTS) => (data.wifi && !qrInRow ? <WifiCard wifi={data.wifi} epoch={epoch} place={place} avoid={hasTiles ? tilesSide : undefined} /> : null);
    const quiet = isQuietTime(clock.minuteOfDay, s.quietStart, s.quietEnd);
    const hasPhotos = s.showPhotos && data.photos.length > 0;
    const photoBreak = hasPhotos && !someoneHere && inPhotoBreak(clock.minuteOfHour, s.photoBreakMinutes);
    const swapped = sidesSwapped(epoch, s.swapHours);
    // Burn-in care: a small nudge every 3 minutes plus a bigger move every 30, with the layout a touch
    // smaller so the moved edges stay on screen.
    const nudge = s.pixelShift ? pixelShiftOffset(epoch) : { x: 0, y: 0 };
    const drift = s.pixelShift ? layoutDrift(epoch) : { x: 0, y: 0 };
    const shiftStyle = {
      transform: `translate(calc(${nudge.x}px + ${drift.x}vmin), calc(${nudge.y}px + ${drift.y}vmin))${s.pixelShift ? ` scale(${DRIFT_SCALE})` : ""}`,
      transition: "transform 2s ease-in-out",
    };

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

    // With nothing left today, the next few things coming up fill the space instead.
    const nextUp = week.flatMap((d) => d.events.map((ev) => ({ ev, day: d.label }))).slice(0, tileDocked ? 3 : 5);
    const agenda = s.showCalendar ? (
      <section className="min-h-0 flex-1 overflow-hidden">
        <h2 className="mb-[0.6vw] text-[1vw] font-medium uppercase tracking-[0.2em] text-amber-400/90">Today</h2>
        {/* Today's school day, lunch and dinner (the strip below starts tomorrow). */}
        {today ? <DayExtras d={today} wide /> : null}
        {todayLeft.length === 0 ? (
          <>
            <p className="text-[1.3vw] text-stone-400">{today?.events.length ? "That's everything for today." : "Nothing on the calendar today."}</p>
            {nextUp.length ? (
              <>
                <h2 className="mb-[0.6vw] mt-[1.6vw] text-[1vw] font-medium uppercase tracking-[0.2em] text-stone-500">Coming up</h2>
                <ul className="space-y-[0.6vw] text-stone-300">
                  {nextUp.map(({ ev, day }) => (
                    <EventLine key={ev.id} ev={{ ...ev, timeLabel: `${day} · ${ev.timeLabel}` }} />
                  ))}
                </ul>
              </>
            ) : null}
          </>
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

    const listCount =
      Number(s.showTodos && data.todos.length > 0) + Number(s.showShopping && data.shopping.length > 0) + Number(s.showChores && data.chores.length > 0);
    const lists =
      listCount > 0 ? (
        <section
          className="grid shrink-0 gap-[1.5vw] border-t border-white/10 pt-[1vw] text-[1.05vw]"
          style={{ gridTemplateColumns: `repeat(${Math.max(2, listCount)}, minmax(0, 1fr))` }}
        >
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
          {s.showShopping && data.shopping.length > 0 ? (
            <div className="min-w-0">
              <h2 className="mb-[0.4vw] text-[0.9vw] font-medium uppercase tracking-[0.2em] text-stone-500">Shopping</h2>
              <ul className="space-y-[0.25vw]">
                {data.shopping.slice(0, 5).map((t) => (
                  <li key={t.id} className="truncate">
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
        {/* Room for the corner window, which sits here above the week strip. */}
        {tileDocked ? <div className="shrink-0" style={{ height: tileHeight }} /> : null}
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
                <DayExtras d={d} wide />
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

    const portrait = s.layout === "portrait" || (s.layout === "auto" && screenIsPortrait);
    // The month grid over the photo works on a wide screen too; the other looks keep the wide layout.
    if (portrait || s.style === "classic") {
      const weeks: HubDay[][] = [];
      const monthDays = data.month?.days ?? [];
      for (let i = 0; i < monthDays.length; i += 7) weeks.push(monthDays.slice(i, i + 7));
      if (fitWeeks) weeks.splice(fitWeeks);
      const checklist = [
        ...(s.showShopping ? data.shopping.map((t) => ({ key: t.id, text: t.title, done: false, warn: false })) : []),
        ...(s.showTodos ? data.todos.map((t) => ({ key: t.id, text: t.title, done: false, warn: t.overdue })) : []),
        ...(s.showChores
          ? data.chores.flatMap((k) => k.chores.map((c) => ({ key: c.id, text: `${k.name}: ${c.title}`, done: c.done, warn: false })))
          : []),
      ].slice(0, 6);
      const w = s.showWeather ? data.weather : null;
      const hm = (iso: string | null) => {
        if (!iso) return null;
        const h = Number(iso.slice(11, 13));
        return `${h % 12 || 12}:${iso.slice(14, 16)}${h < 12 ? "am" : "pm"}`;
      };
      const shadow = "[text-shadow:0_1px_8px_rgba(0,0,0,0.85)]";
      // Burn-in: the clock and weather trade corners every few hours instead of moving the whole panel.
      const flip = swapped ? "flex-row-reverse" : "flex-row";

      const upcoming = (data.calendar?.days ?? []).map((d) => ({
        ...d,
        events: d.isToday ? d.events.filter((e) => e.allDay || new Date(e.endAt).getTime() > epoch) : d.events,
      }));
      const dayTitle = (d: HubDay) =>
        d.isToday || d.label === "Tomorrow"
          ? d.label
          : `${d.label}, ${MONTHS[Number(d.date.slice(5, 7)) - 1]} ${d.dayOfMonth}`;
      const forecast = (date: string) => w?.days.find((x) => x.date === date);
      const previewBadge = !token ? (
        <p className="absolute left-1/2 top-[1vw] z-10 -translate-x-1/2 rounded-full bg-amber-500/90 px-[2vw] py-[0.4vw] text-[1.8vw] font-medium text-stone-950">
          Preview. Add your TV in Settings, TV hub.
        </p>
      ) : null;
      const errorLine = error ? <p className="absolute bottom-[1vw] left-1/2 -translate-x-1/2 text-[1.6vw] text-rose-300/80">{error}</p> : null;

      if (s.style === "agenda") {
        // Big print for reading across the room: photo with clock, then days as a list.
        let shown = 0;
        const budget = 16;
        return (
          <div className="fixed inset-0 z-[1000] cursor-none overflow-hidden bg-[#0d0c0b] text-stone-100 select-none">
            <div className={`absolute inset-0 flex ${swapped ? "flex-col-reverse" : "flex-col"}`} style={shiftStyle}>
              <div className="relative h-[34%] shrink-0 overflow-hidden bg-[#1c1916]">
                {hasPhotos ? <Slideshow photos={data.photos} seconds={s.photoSeconds} fit={s.photoFit} photoUrl={photoUrl} /> : null}
                <div className="absolute inset-x-0 bottom-0 h-[60%] bg-gradient-to-t from-black/80 to-transparent" />
                <div className={`absolute bottom-[2.5vw] left-[4vw] ${shadow}`}>
                  <p className="text-[15vw] font-extralight leading-none tracking-tight tabular-nums">
                    {clock.time}
                    <span className="ml-[1vw] text-[4vw] font-light text-stone-300">{clock.ampm}</span>
                  </p>
                  <p className="mt-[0.6vw] text-[3.8vw] font-light">{clock.date}</p>
                </div>
              </div>
              {w ? (
                <div className="flex shrink-0 items-center justify-between border-b border-white/10 px-[4vw] py-[2vw]">
                  <div className="flex items-center gap-[2vw]">
                    <span className="text-[8vw] leading-none">{w.now.icon}</span>
                    <div>
                      <p className="text-[7vw] font-light leading-none">{w.now.tempF}°</p>
                      <p className="text-[2.4vw] text-stone-400">
                        {w.now.label}
                        {w.now.feelsLikeF != null ? ` · feels ${w.now.feelsLikeF}°` : ""}
                      </p>
                    </div>
                  </div>
                  <div className="flex gap-[3.5vw] text-center">
                    {w.days.slice(1, 5).map((d) => (
                      <div key={d.date}>
                        <p className="text-[2.3vw] text-stone-400">{WEEKDAYS[new Date(`${d.date}T12:00:00`).getDay()]}</p>
                        <p className="text-[4.2vw] leading-tight">{d.icon}</p>
                        <p className="text-[2.4vw]">
                          {d.highF}° <span className="text-stone-500">{d.lowF}°</span>
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}
              <div className="min-h-0 flex-1 overflow-hidden px-[4vw] pt-[2.5vw] [mask-image:linear-gradient(to_bottom,black_88%,transparent)]">
                {s.showCalendar
                  ? upcoming.map((d) => {
                      const extras = Boolean(d.school || d.schoolMeals.length || d.dinner);
                      // Days with nothing to show are skipped before they use any of the room.
                      if (!d.events.length && !d.isToday && !extras) return null;
                      if (shown >= budget) return null;
                      // One line for the day's heading, then as many events as still fit.
                      const list = d.events.slice(0, Math.max(0, budget - shown - 1));
                      shown += list.length + 1;
                      if (!list.length && !d.isToday && !extras) return null;
                      const f = forecast(d.date);
                      return (
                        <section key={d.date} className="mb-[2.4vw]">
                          <h2 className="mb-[1vw] flex items-baseline justify-between text-[2.6vw] font-semibold uppercase tracking-[0.12em] text-amber-400">
                            <span>{dayTitle(d)}</span>
                            {f && !d.isToday ? (
                              <span className="text-[2.2vw] font-normal normal-case tracking-normal text-stone-500">
                                {f.icon} {f.highF}°/{f.lowF}°
                              </span>
                            ) : null}
                          </h2>
                          <DayExtras d={d} big />
                          {list.length ? (
                            <ul className="space-y-[1.1vw]">
                              {list.map((ev) => (
                                <li key={ev.id} className="flex items-baseline gap-[2vw]">
                                  <span className="h-[2vw] w-[2vw] shrink-0 rounded-full" style={{ background: ev.color }} />
                                  <span className="w-[15vw] shrink-0 text-[2.8vw] tabular-nums text-stone-400">
                                    {ev.allDay ? "All day" : ev.shortTime}
                                  </span>
                                  <span className="min-w-0 truncate text-[3.4vw]">{ev.title}</span>
                                </li>
                              ))}
                            </ul>
                          ) : (
                            d.isToday ? <p className="text-[2.8vw] text-stone-500">Nothing else today</p> : null
                          )}
                        </section>
                      );
                    })
                  : null}
              </div>
              {checklist.length ? (
                <div className="grid shrink-0 grid-cols-2 gap-x-[4vw] gap-y-[0.8vw] border-t border-white/10 px-[4vw] py-[2vw] text-[2.6vw]">
                  {checklist.map((c) => (
                    <span key={c.key} className={`truncate ${c.done ? "text-stone-500 line-through" : c.warn ? "text-rose-300" : ""}`}>
                      {c.done ? "☑" : "☐"} {c.text}
                    </span>
                  ))}
                </div>
              ) : null}
            </div>
            {wifiCard("top")}
          {previewBadge}
            {errorLine}
          </div>
        );
      }

      if (s.style === "frame") {
        // Photo first: the whole screen is the photo, with one solid card of what matters.
        const next = upcoming.flatMap((d) => d.events.map((e) => ({ ...e, day: dayTitle(d) }))).slice(0, 6);
        // School days off, lunch and dinner for the days in the card (and today, even with no events).
        const extraDays = upcoming.filter((d) => (d.isToday || next.some((e) => e.day === dayTitle(d))) && (d.school || d.schoolMeals.length || d.dinner));
        return (
          <div className="fixed inset-0 z-[1000] cursor-none overflow-hidden bg-black text-stone-100 select-none">
            <Slideshow photos={data.photos} seconds={s.photoSeconds} fit={s.photoFit} photoUrl={photoUrl} />
            <div className="absolute inset-0 bg-gradient-to-b from-black/50 via-transparent to-black/30" />
            <div className="absolute inset-0" style={shiftStyle}>
              <div className={`absolute left-[5vw] right-[5vw] top-[4vw] flex items-start justify-between ${flip} ${shadow}`}>
                <div>
                  <p className="text-[17vw] font-extralight leading-none tracking-tight tabular-nums">{clock.time}</p>
                  <p className="text-[4vw] font-light">{clock.date}</p>
                </div>
                {w ? (
                  <p className="text-right text-[8vw] font-extralight leading-none">
                    {w.now.icon} {w.now.tempF}°
                    <span className="block text-[2.6vw] font-normal text-stone-200">
                      H {w.today.highF}° · L {w.today.lowF}°
                    </span>
                  </p>
                ) : null}
              </div>
              <div className={`absolute inset-x-[4vw] ${swapped ? "top-[30vw]" : "bottom-[4vw]"} rounded-[3vw] bg-black/75 px-[4vw] py-[3.5vw]`}>
                {s.showCalendar ? (
                  <ul className="space-y-[1.6vw]">
                    {next.map((ev, i) => (
                      <li key={ev.id} className="flex items-center gap-[2.5vw]">
                        <span className="h-[5vw] w-[0.8vw] shrink-0 rounded-full" style={{ background: ev.color }} />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[3.6vw]">{ev.title}</span>
                          <span className="block text-[2.4vw] text-stone-400">
                            {next[i - 1]?.day === ev.day && i > 0 ? "" : `${ev.day} · `}
                            {ev.allDay ? "All day" : ev.timeLabel}
                          </span>
                        </span>
                      </li>
                    ))}
                    {next.length === 0 ? <li className="text-[3vw] text-stone-400">Nothing coming up</li> : null}
                  </ul>
                ) : null}
                {s.showCalendar && extraDays.length ? (
                  <div className="mt-[2.5vw] space-y-[1vw] border-t border-white/15 pt-[2vw]">
                    {extraDays.map((d) => (
                      <div key={d.date}>
                        <p className="text-[2.2vw] text-stone-400">{dayTitle(d)}</p>
                        <DayExtras d={d} big />
                      </div>
                    ))}
                  </div>
                ) : null}
                {w ? (
                  <div className="mt-[3vw] flex justify-between border-t border-white/15 pt-[2.5vw] text-center">
                    {w.days.slice(0, 5).map((d, i) => (
                      <div key={d.date}>
                        <p className="text-[2.3vw] text-stone-400">{i === 0 ? "Today" : WEEKDAYS[new Date(`${d.date}T12:00:00`).getDay()]}</p>
                        <p className="text-[4.4vw] leading-tight">{d.icon}</p>
                        <p className="text-[2.4vw]">
                          {d.highF}° <span className="text-stone-500">{d.lowF}°</span>
                        </p>
                      </div>
                    ))}
                  </div>
                ) : null}
                {checklist.length ? (
                  <p className="mt-[2.5vw] border-t border-white/15 pt-[2vw] text-[2.5vw] text-stone-300">
                    {checklist.map((c) => `${c.done ? "☑" : "☐"} ${c.text}`).join("    ")}
                  </p>
                ) : null}
              </div>
            </div>
            {wifiCard(swapped ? "top" : "middle")}
          {previewBadge}
            {errorLine}
          </div>
        );
      }


      // Month grid floating over a full-screen photo. Solid translucent panels, no blur: cheap on an older Pi.
      const todayKey = monthDays.find((d) => d.isToday)?.date;
      // Today's colour (Settings, TV hub): the weekday name, the date circle and an outline round the whole day.
      const today = /^#[0-9a-fA-F]{6}$/.test(s.todayColor ?? "") ? s.todayColor! : "#f59e0b";
      const todayInk = inkOn(today);
      return (
        <div
          className="fixed inset-0 z-[1000] cursor-none overflow-hidden bg-black text-stone-100 select-none"
          // Sizes are in --u: 1vw on a tall screen; on a wide one, a share of the height, so the same
          // grid fits a TV the other way up.
          // --ub keeps the base size; the calendar panel scales --u by the chosen text size.
          style={{ "--u": portrait ? "1vw" : "0.85vh", "--ub": portrait ? "1vw" : "0.85vh" } as React.CSSProperties}
        >
          {hasPhotos ? <Slideshow photos={data.photos} seconds={s.photoSeconds} fit={s.photoFit} photoUrl={photoUrl} /> : null}
          {/* Darker shade over the photo so the clock and calendar read easily from across the room. */}
          <div className="absolute inset-0 bg-gradient-to-b from-black/60 via-black/30 to-black/55" />
          <div className="absolute inset-0 flex flex-col" style={shiftStyle}>
            <div
              className={`flex shrink-0 items-start justify-between gap-x-[calc(3*var(--u))] px-[calc(4*var(--u))] pb-[calc(3*var(--u))] pt-[calc(3.5*var(--u))] ${flip} ${shadow}`}
              // Clock, date and weather a touch (5%) smaller than the base size, so the calendar gets the room.
              style={{ "--u": "calc(var(--ub) * 0.95)" } as React.CSSProperties}
            >
              <div className={`shrink-0 ${swapped ? "text-right" : ""}`}>
                <p className="text-[length:calc(12*var(--u))] font-extralight leading-none tracking-tight tabular-nums">
                  {clock.time}
                  <span className="ml-[calc(1*var(--u))] text-[length:calc(3.4*var(--u))] font-light text-stone-200">{clock.ampm}</span>
                </p>
                <p className="mt-[calc(0.8*var(--u))] whitespace-nowrap text-[length:calc(3.6*var(--u))] font-light">{clock.date}</p>
              </div>
              {w ? (
                <div className={`min-w-0 ${swapped ? "text-left" : "text-right"}`}>
                  <p className="text-[length:calc(10*var(--u))] font-extralight leading-none">
                    <span className="mr-[calc(1.2*var(--u))] align-top text-[length:calc(7*var(--u))]">{w.now.icon}</span>
                    {w.now.tempF}°
                  </p>
                  <p className="mt-[calc(0.8*var(--u))] text-[length:calc(2.6*var(--u))] text-stone-100">
                    {w.now.label}
                    {w.now.feelsLikeF != null ? ` · Feels like ${w.now.feelsLikeF}°` : ""}
                  </p>
                  <p className="mt-[calc(0.3*var(--u))] text-[length:calc(2.2*var(--u))] text-stone-300">
                    {[
                      `H ${w.today.highF}° L ${w.today.lowF}°`,
                      w.now.windMph != null ? `${w.now.windMph} mph ${w.now.windDir ?? ""}`.trim() : null,
                      w.now.humidity != null ? `${w.now.humidity}% humidity` : null,
                      hm(w.today.sunset) ? `Sunset ${hm(w.today.sunset)}` : null,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                </div>
              ) : data.weatherMissing ? (
                <p className="max-w-[calc(30*var(--u))] text-right text-[length:calc(2*var(--u))] text-stone-300">Add your address in SlipNote Settings for the weather.</p>
              ) : null}
            </div>

            {s.showCalendar ? (
              <div
                className="mx-[calc(2.5*var(--ub))] mb-[calc(2.5*var(--ub))] flex min-h-0 flex-1 flex-col overflow-hidden rounded-[calc(2*var(--ub))] bg-[#0c0b0a]/80"
                ref={monthBox}
                style={{ "--u": `calc(var(--ub) * ${textScale * fitShrink})`, marginBottom: rowReserve } as React.CSSProperties}
              >
                <div className="grid shrink-0 grid-cols-7 border-b border-white/10 px-[calc(1*var(--u))] py-[calc(1.2*var(--u))] text-center text-[length:calc(1.9*var(--u))] font-medium uppercase tracking-[0.18em] text-stone-400">
                  {WEEKDAYS.map((d, i) => (
                    <span key={d} style={weeks[0]?.[i]?.date === todayKey ? { color: today } : undefined}>
                      {d}
                    </span>
                  ))}
                </div>
                {weeks.map((week, wi) => (
                  <div key={week[0]!.date} data-week className={`grid min-h-0 flex-[1_1_auto] grid-cols-7 px-[calc(1*var(--u))] ${wi > 0 ? "border-t border-white/10" : ""}`}>
                    {week.map((d, di) => {
                      const showMonth = (wi === 0 && di === 0) || d.dayOfMonth === 1;
                      const f = forecast(d.date);
                      return (
                        <div
                          key={d.date}
                          className={`min-w-0 overflow-hidden px-[calc(0.6*var(--ub))] pt-[calc(1*var(--u))] ${d.isPast ? "opacity-40" : ""} ${di > 0 ? "border-l border-white/5" : ""} ${
                            d.isToday ? "rounded-[calc(1*var(--u))]" : ""
                          }`}
                          style={d.isToday ? { boxShadow: `inset 0 0 0 calc(0.35 * var(--u)) ${today}`, background: `${today}26` } : undefined}
                        >
                          <div
                            className="mb-[calc(0.8*var(--u))] flex flex-wrap items-start justify-between gap-x-[calc(0.3*var(--u))]"
                            // The date number matches the weather icon beside it, so it grows with it (up to Medium).
                            style={textScale > 1.29 ? ({ "--u": `calc(var(--ub) * ${1.29 * fitShrink})` } as React.CSSProperties) : undefined}
                          >
                            {d.isToday ? (
                              <span
                                className="inline-flex h-[calc(4*var(--u))] min-w-[calc(4*var(--u))] items-center justify-center rounded-full px-[calc(0.5*var(--u))] text-[length:calc(2.8*var(--u))] font-semibold leading-none"
                                style={{ background: today, color: todayInk }}
                              >
                                {d.dayOfMonth}
                              </span>
                            ) : (
                              <span className="whitespace-nowrap text-[length:calc(3*var(--u))] font-semibold leading-none">
                                {showMonth ? (
                                  <span className="mr-[calc(0.3*var(--u))] text-[length:calc(1.6*var(--u))] font-medium uppercase tracking-wide text-stone-300">
                                    {MONTHS[Number(d.date.slice(5, 7)) - 1]}
                                  </span>
                                ) : null}
                                {d.dayOfMonth}
                              </span>
                            )}
                            {f && !d.isPast ? (
                              // The weather (and the date) grow only up to the Medium size, so they still fit the narrow day.
                              <span className="ml-auto shrink-0 text-right leading-none">
                                <span className="block text-[length:calc(2.8*var(--u))]">{f.icon}</span>
                                <span className="block whitespace-nowrap text-[length:calc(1.8*var(--u))] text-stone-200">
                                  {f.highF}°<span className="text-stone-400">/{f.lowF}°</span>
                                </span>
                              </span>
                            ) : null}
                          </div>
                          {/* Days already gone show only their date, so their events don't take a week's height. */}
                          {d.isPast ? null : <DayExtras d={d} />}
                          <ul className="space-y-[calc(0.8*var(--u))]">
                            {(d.isPast ? [] : d.events).map((ev) => (
                              <li
                                key={ev.id}
                                className={`flex min-w-0 text-[length:calc(1.75*var(--u))] leading-[1.25] ${roomy ? "gap-[calc(0.6*var(--u))]" : "border-l-[calc(0.45*var(--ub))] pl-[calc(0.6*var(--ub))]"}`}
                                style={roomy ? undefined : { borderColor: ev.color }}
                              >
                                {/* Big text: a coloured edge instead of a dot leaves room for whole words. */}
                                {roomy ? <span className="mt-[calc(0.55*var(--u))] h-[calc(1*var(--u))] w-[calc(1*var(--u))] shrink-0 rounded-full" style={{ background: ev.color }} /> : null}
                                {/* Time and title in the calendar's own colour, so you can tell whose it is at a glance. */}
                                <span className="min-w-0 break-words font-medium [text-shadow:0_1px_3px_rgba(0,0,0,0.9)]" style={{ color: ev.color }}>
                                  {ev.shortTime ? <span>{ev.shortTime} </span> : null}
                                  {ev.title}
                                </span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      );
                    })}
                  </div>
                ))}
              </div>
            ) : (
              <div className="flex-1" />
            )}
          </div>
          {wifiCard("bottom")}
          {previewBadge}
          {errorLine}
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
          {weekStrip ? (
            <div className="mt-[0.5vw] shrink-0 overflow-hidden rounded-[0.6vw]" style={{ height: `${STRIP}%` }}>
              {weekStrip}
            </div>
          ) : null}
        </div>
        {hasPhotos ? wifiCard(swapped ? "wideRight" : "wideLeft") : wifiCard("bottom")}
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
  })();
  const quietNow = isQuietTime(clock.minuteOfDay, s.quietStart, s.quietEnd);
  // Nobody seen for a while: the screensaver. Without a working camera the screen stays awake.
  const idle =
    Boolean(token) &&
    s.presenceEnabled &&
    presence.available === true &&
    presence.lastMotion > 0 &&
    !quietNow &&
    epoch - presence.lastMotion > s.presenceIdleMinutes * 60_000 &&
    (minutesSinceQuietEnd(clock.minuteOfDay, s.quietStart, s.quietEnd) ?? Infinity) >= s.presenceIdleMinutes;
  const tilesHidden =
    quietNow || idle || (s.showPhotos && data.photos.length > 0 && !someoneHere && inPhotoBreak(clock.minuteOfHour, s.photoBreakMinutes));
  return (
    <>
      {/* A screen on the wall has no mouse: never show a pointer, even over the camera tiles or the screensaver. */}
      {token ? <style>{"html,body,body *{cursor:none!important}"}</style> : null}
      {content}
      {token && s.presenceEnabled ? (
        <Screensaver
          active={idle}
          style={s.screensaverStyle}
          effect={s.screensaverEffect}
          photoUrls={data.photos.map((p) => photoUrl(p.id))}
          seconds={s.photoSeconds}
          fit={s.photoFit}
          time={`${clock.time} ${clock.ampm}`}
          epoch={epoch}
          day={clock.date}
        />
      ) : null}
      {/* The motion helper saw someone: a little sign for 3 s (not at night, when the screen is dark). */}
      {token && s.presenceEnabled && !quietNow ? <MotionEmoji at={presence.helperMotion} /> : null}
      {presence.check ? (
        // Camera check (open the screen's address with ?motion=1): shows what the motion sensing sees.
        <div className="fixed left-[1vw] top-[1vw] z-[3000] max-w-[40vw] rounded-lg bg-black/85 px-[1vw] py-[0.6vw] font-mono text-[max(12px,1vw)] text-white">
          <p>{presence.check.camera}</p>
          <p>
            Movement {presence.check.level}% · wakes at {presence.check.wakes}%{" "}
            <span className={presence.check.level > presence.check.wakes ? "text-emerald-400" : "text-stone-400"}>
              {presence.check.level > presence.check.wakes ? "● moving" : "○ still"}
            </span>
          </p>
          <p>Screensaver: {idle ? "on" : "off"} · starts after {s.presenceIdleMinutes} min with no one seen</p>
        </div>
      ) : null}
      {/* Night mode and photo breaks: the timed reload waits, so a dark screen never flashes. */}
      {tilesHidden ? <span data-hold-reload hidden /> : null}
      <CameraLayer
        q={q}
        camera={data.camera}
        securityCam={securityCam}
        doorbell={doorbell}
        size={s.cameraSize}
        spot={tileDocked ? (tilesSide === "left" ? 0 : 2) : rowSpot(epoch)}
        single={tileDocked}
        extra={qrInRow && data.wifi ? <WifiBadge wifi={data.wifi} /> : undefined}
        tilesHidden={tilesHidden}
        bottom={tileDocked ? `calc(${STRIP}% + 1.5vw)` : undefined}
      />
    </>
  );
}
