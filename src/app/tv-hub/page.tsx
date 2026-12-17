"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { ColorPicker } from "@/components/hub/ColorPicker";
import { ConnectScreen } from "@/components/hub/ConnectScreen";
import { AddGoogleCalendar } from "@/components/hub/AddGoogleCalendar";
import { CamsSettings } from "@/components/hub/CamsSettings";
import { FoldCard } from "@/components/hub/FoldCard";
import { GoogleCalendarPicker } from "@/components/hub/GoogleCalendarPicker";
import { PresenceSettings } from "@/components/hub/PresenceSettings";
import { ScreenSettings } from "@/components/hub/ScreenSettings";
import { HUB_PALETTE } from "@/lib/hub/screen-care";
import { copyText, selectText } from "@/lib/copy-text";
import {
  clientApi,
  setCsrfToken,
  type CalendarSourceWire,
  type HubDisplayWire,
  type HubSettingsResponse,
} from "@/lib/client-api";

const card = "rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-4";
const input = "w-full rounded-lg border border-[var(--line)] bg-[var(--background)] px-3 py-2 text-sm";

/** A night-mode time: saved only when it really changed, and shown as unsaved if the save fails. */
function NightTime({ label, value, disabled, onSave }: { label: string; value: string; disabled?: boolean; onSave: (v: string) => Promise<boolean> }) {
  const [draft, setDraft] = useState(value);
  const [failed, setFailed] = useState(false);
  const [saved, setSaved] = useState(value);
  // The newest time sent and not answered yet. Saves go one after another (the page queues them),
  // so while one is out the box keeps what was typed: an older save's answer can't replace it.
  const [pending, setPending] = useState<string | null>(null);
  const sent = useRef(0);
  if (saved !== value) {
    // The setting changed (a save, another one, a reload): follow it if nothing typed is waiting.
    setSaved(value);
    if (pending === null && draft === saved) setDraft(value);
    setFailed(false);
  }
  return (
    <span className="block">
      <input
        type="time"
        className={`${input} ${failed ? "border-rose-400" : ""}`}
        disabled={disabled}
        value={draft}
        aria-label={label}
        aria-invalid={failed || undefined}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => {
          // Compared with the newest time sent, so going back to the saved time while a save is out
          // is sent too.
          if (!draft || draft === (pending ?? value)) {
            // Typed back to the saved time with nothing out: it's saved, so not "Not saved".
            if (pending === null && draft === value) setFailed(false);
            return;
          }
          const mine = ++sent.current;
          setPending(draft);
          void onSave(draft).then((ok) => {
            if (mine !== sent.current) return;
            setFailed(!ok);
            setPending(null);
          });
        }}
      />
      {failed ? <span className="mt-1 block text-xs text-rose-400">Not saved</span> : null}
    </span>
  );
}

function Toggle({ label, hint, checked, onChange, disabled }: { label: string; hint?: string; checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <label className="flex items-start justify-between gap-4 py-2">
      <span>
        <span className="block text-[15px]">{label}</span>
        {hint ? <span className="block text-xs text-[var(--muted)]">{hint}</span> : null}
      </span>
      <input type="checkbox" className="mt-1 h-5 w-5 accent-amber-500" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
    </label>
  );
}

/**
 * The hub page in a small frame, drawn at TV size and scaled down to fit.
 * With `fill`, it grows to the space its column gives it (width and height), for the
 * wide-screen layout where a tall preview stays put beside the settings. With `full`, it
 * takes the whole width of its column (a wide TV on a wide screen).
 */
function HubPreview({ portrait, fill, full, size: tv }: { portrait: boolean; fill?: boolean; full?: boolean; size?: { w: number; h: number } | null }) {
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  // The main screen's own size when it has reported one; otherwise a usual 1080p TV.
  const tvW = tv ? tv.w : portrait ? 1080 : 1920;
  const tvH = tv ? tv.h : portrait ? 1920 : 1080;
  // A tall TV preview is kept narrower so it doesn't take the whole phone screen.
  // A wide preview on a wide screen also stays short enough to fit the window under its title.
  const maxW = full ? (Math.max(0, window.innerHeight - 160) * tvW) / tvH : portrait ? 300 : 640;
  const w = Math.max(0, Math.floor(fill && size.h > 0 ? Math.min(size.w, (size.h * tvW) / tvH) : Math.min(size.w, maxW)));
  const scale = w / tvW;
  return (
    <div ref={box} className={fill ? "mt-3 min-h-0 w-full flex-1" : "mt-3 w-full"}>
      <a
        href="/hub"
        target="_blank"
        rel="noopener"
        aria-label="Open the TV preview full size"
        className="relative mx-auto block overflow-hidden rounded-xl border border-[var(--line)] bg-black"
        style={{ width: w > 0 ? w : "100%", height: w > 0 ? tvH * scale : 200 }}
      >
        {w > 0 ? (
          <iframe
            src="/hub"
            title="TV preview"
            tabIndex={-1}
            className="pointer-events-none absolute left-0 top-0 origin-top-left border-0"
            style={{ width: tvW, height: tvH, transform: `scale(${scale})` }}
          />
        ) : null}
      </a>
    </div>
  );
}

/** True on screens wide enough for the side-by-side layout (Tailwind's xl). */
function useWide(): boolean {
  const [wide, setWide] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 80rem)");
    const on = () => setWide(mq.matches);
    on();
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  return wide;
}

function ago(iso: string | null): string {
  if (!iso) return "not connected yet";
  const mins = Math.round((Date.now() - new Date(iso).getTime()) / 60_000);
  if (mins < 10) return "on now";
  if (mins < 120) return `last seen ${mins} minutes ago`;
  return `last seen ${new Date(iso).toLocaleString()}`;
}

export default function TvHubPage() {
  const [data, setData] = useState<HubSettingsResponse | null>(null);
  const [openScreen, setOpenScreen] = useState<string | null>(null);
  const [reconnecting, setReconnecting] = useState<string | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [newName, setNewName] = useState("Living room TV");
  const [created, setCreated] = useState<{ display: HubDisplayWire; token: string } | null>(null);
  const [tvOn, setTvOn] = useState("");
  const [tvOff, setTvOff] = useState("");
  const [drive, setDrive] = useState("");
  const [schoolUrl, setSchoolUrl] = useState("");
  const [wifiSsid, setWifiSsid] = useState("");
  const [wifiPassword, setWifiPassword] = useState("");
  const [uploading, setUploading] = useState(false);
  const [photos, setPhotos] = useState<{ id: string; ref: string }[]>([]);
  // How many uploads there are now (after an upload or a removal), once the list has loaded.
  const [photosLoaded, setPhotosLoaded] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [photosShown, setPhotosShown] = useState(40);
  // The saved values the text boxes started from: a reload only refreshes a box nobody has typed in.
  const confirmed = useRef({ drive: "", school: "", wifi: "" });
  // Settings saves go one after another, so an older answer can never show over a newer one.
  const saving = useRef<Promise<unknown>>(Promise.resolve());
  const fileRef = useRef<HTMLInputElement>(null);
  const piLine = useRef<HTMLTextAreaElement>(null);
  const [calendars, setCalendars] = useState<CalendarSourceWire[]>([]);
  const [googleSignIn, setGoogleSignIn] = useState(false);
  // Bumped after each change so the preview below reloads and shows it.
  const [previewKey, setPreviewKey] = useState(0);
  const wide = useWide();

  // For each calendar setting being changed: the value the server holds (calSaved), the newest value
  // asked for (calWant) and which change is the newest (calLatest). Changes to one setting are sent
  // one after another, so a success is what the server holds then; a failed change goes back to that,
  // and only if no newer change came after it. A reload is the newest word on what's saved, unless a
  // change was saved after its request went out (calRev counts saves): then that save wins. Either
  // way, a change still being sent keeps showing what was asked for.
  const calSaved = useRef(new Map<string, unknown>());
  const calSavedRev = useRef(new Map<string, number>());
  const calRev = useRef(0);
  const calLatest = useRef(new Map<string, number>());
  const calQueue = useRef(new Map<string, Promise<unknown>>());
  const calPending = useRef(new Map<string, number>());
  const calWant = useRef(new Map<string, unknown>());
  // Only the newest calendar-list request is shown: an older one that answers late read the list
  // before a change the newer one already saw.
  const calRequest = useRef(0);
  /** Start reading the calendar list: what newCalList needs to know about this request. */
  const calRead = () => ({ request: ++calRequest.current, readFrom: calRev.current });
  /** Show a freshly read calendar list, unless a newer read was started since. */
  const newCalList = (sources: CalendarSourceWire[], read: { request: number; readFrom: number }) => {
    if (read.request !== calRequest.current) return false;
    setCalendars(
      sources.map((c) => {
        let row = c;
        for (const field of ["color", "hubKind", "showOnHub"] as const) {
          const key = `${c.id}:${field}`;
          if (!calSaved.current.has(key)) continue; // never changed here: the list is right
          if ((calSavedRev.current.get(key) ?? 0) > read.readFrom) row = { ...row, [field]: calSaved.current.get(key) };
          else calSaved.current.set(key, field === "showOnHub" ? (c.showOnHub ?? true) : c[field]);
          if (calPending.current.get(key)) row = { ...row, [field]: calWant.current.get(key) };
        }
        return row;
      }),
    );
    return true;
  };
  const patchCalendar = <K extends "color" | "hubKind" | "showOnHub">(c: CalendarSourceWire, field: K, value: CalendarSourceWire[K], ok: string) => {
    const key = `${c.id}:${field}`;
    if (!calSaved.current.has(key)) calSaved.current.set(key, field === "showOnHub" ? (c.showOnHub ?? true) : c[field]);
    const mine = (calLatest.current.get(key) ?? 0) + 1;
    calLatest.current.set(key, mine);
    calWant.current.set(key, value);
    setCalendars((cur) => cur.map((x) => (x.id === c.id ? { ...x, [field]: value } : x)));
    const send = () => clientApi.patchCalendarSource(c.id, { [field]: value });
    calPending.current.set(key, (calPending.current.get(key) ?? 0) + 1);
    const run = (calQueue.current.get(key) ?? Promise.resolve()).then(send, send);
    calQueue.current.set(key, run.catch(() => undefined));
    void run
      .finally(() => calPending.current.set(key, (calPending.current.get(key) ?? 1) - 1))
      .catch(() => undefined);
    run
      .then(() => {
        // Changes to one setting are sent in order, so this is what the server holds now.
        calSaved.current.set(key, value);
        calSavedRev.current.set(key, ++calRev.current);
        setMsg(ok);
        setPreviewKey((k) => k + 1);
      })
      .catch((err: unknown) => {
        if (calLatest.current.get(key) === mine) {
          const back = calSaved.current.get(key);
          setCalendars((cur) => cur.map((x) => (x.id === c.id ? { ...x, [field]: back } : x)));
        }
        setMsg(err instanceof Error ? err.message : "Couldn't save");
      });
  };
  const reloadCalendars = useCallback(async () => {
    const read = calRead();
    const cal = await clientApi.calendarSources().catch(() => ({ sources: [], googleCalendarEnabled: false }));
    if (!newCalList(cal.sources, read)) return;
    setGoogleSignIn(Boolean(cal.googleCalendarEnabled));
    setPreviewKey((k) => k + 1);
  }, []);

  // Only the newest photo-list request is shown: an older one could still hold a removed photo.
  const photoRequest = useRef(0);
  const loadPhotos = useCallback(async () => {
    const request = ++photoRequest.current;
    try {
      const result = await clientApi.hubPhotos();
      if (request !== photoRequest.current) return;
      setPhotos(result.photos);
      setPhotosLoaded(true);
      setPhotoError(null);
    } catch (e) {
      if (request !== photoRequest.current) return;
      setPhotoError(e instanceof Error ? e.message : "Couldn't load the uploaded photos.");
    }
  }, []);

  const load = useCallback(async () => {
    const me = await clientApi.me();
    if (me.csrfToken) setCsrfToken(me.csrfToken);
    setIsAdmin(me.user.role === "ADMIN");
    const d = await clientApi.hubSettings();
    setData(d);
    const was = confirmed.current;
    setDrive((cur) => (cur === was.drive ? d.settings.driveFolderUrl : cur));
    setSchoolUrl((cur) => (cur === was.school ? d.settings.schoolMenuUrl : cur));
    setWifiSsid((cur) => (cur === was.wifi ? d.settings.wifiSsid : cur));
    confirmed.current = { drive: d.settings.driveFolderUrl, school: d.settings.schoolMenuUrl, wifi: d.settings.wifiSsid };
    // Photos and calendars load on their own: one failing doesn't stop the rest of the page.
    void loadPhotos();
    const read = calRead();
    void clientApi
      .calendarSources()
      .catch(() => ({ sources: [], googleCalendarEnabled: false }))
      .then((cal) => {
        if (newCalList(cal.sources, read)) setGoogleSignIn(Boolean(cal.googleCalendarEnabled));
      });
  }, [loadPhotos]);

  useEffect(() => {
    const t = setTimeout(() => {
      load().catch((e) => {
        // Only a lost sign-in goes to the login page; anything else is shown here.
        if (e instanceof Error && /sign in|unauthori[sz]ed|not signed|401/i.test(e.message)) window.location.href = "/login";
        else setMsg(e instanceof Error ? `Couldn't load the TV hub settings: ${e.message}` : "Couldn't load the TV hub settings.");
      });
    }, 0);
    return () => clearTimeout(t);
  }, [load]);

  function save(patch: Parameters<typeof clientApi.patchHubSettings>[0], okText = "Saved. The TV updates within a minute."): Promise<boolean> {
    const run = saving.current.then(() => saveNow(patch, okText));
    saving.current = run.catch(() => undefined);
    return run;
  }

  async function saveNow(patch: Parameters<typeof clientApi.patchHubSettings>[0], okText: string): Promise<boolean> {
    setMsg(null);
    try {
      const r = await clientApi.patchHubSettings(patch);
      setData((cur) => (cur ? { ...cur, settings: r.settings } : cur));
      setPreviewKey((k) => k + 1);
      if (r.schoolCheck) {
        setMsg(
          r.schoolCheck.error
            ? `Saved, but the school menu didn't load: ${r.schoolCheck.error}`
            : r.schoolCheck.days
              ? `Found the school menu for ${r.schoolCheck.days} of the next 14 days.`
              : "Saved. MealViewer has no menu for the next two weeks yet.",
        );
      } else if (r.driveCheck) {
        setMsg(r.driveCheck.error ? r.driveCheck.error : `Found ${r.driveCheck.count} photos in the Google Drive folder.`);
        await load();
      } else setMsg(okText);
      return true;
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Couldn't save");
      return false;
    }
  }

  async function upload(files: FileList | null) {
    if (!files?.length) return;
    setUploading(true);
    setMsg(null);
    // Each photo's result is kept, so one that fails part way through doesn't lose the ones before it.
    let added = 0;
    const failed: string[] = [];
    try {
      // One photo per request, shrunk in the browser when it's large: SlipNote's request filter
      // only passes about 10 MB per request, and a phone photo can be bigger than that.
      const me = await clientApi.me();
      for (const original of Array.from(files)) {
        try {
          const f = await shrinkForUpload(original);
          const form = new FormData();
          form.append("photo", f, original.name);
          const res = await fetch("/api/hub/photos", { method: "POST", body: form, credentials: "include", headers: { "x-csrf-token": me.csrfToken ?? "" } });
          const body = await res.json().catch(() => ({}));
          if (!res.ok) {
            failed.push(`${original.name}: ${body.error ?? "upload failed"}`);
            continue;
          }
          added += body.added ?? 0;
          failed.push(...(body.failed ?? []));
        } catch (e) {
          failed.push(`${original.name}: ${e instanceof Error ? e.message : "upload failed"}`);
        }
      }
    } catch (e) {
      failed.push(e instanceof Error ? e.message : "Upload failed");
    } finally {
      setMsg(`Added ${added} photo${added === 1 ? "" : "s"}.${failed.length ? ` ${failed.join(". ")}.` : ""}`);
      if (added > 0) {
        await loadPhotos();
        setPreviewKey((k) => k + 1);
      }
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  if (!data) return <div className="mx-auto max-w-md px-5 pt-10 text-[var(--muted)]">{msg ?? "Loading…"}</div>;
  const s = data.settings;
  const origin = typeof window !== "undefined" ? window.location.origin : "";
  const link = created ? `${origin}/hub/${created.token}` : "";
  const timesOk = (!tvOn && !tvOff) || (/^([01]?\d|2[0-3]):[0-5]\d$/.test(tvOn) && /^([01]?\d|2[0-3]):[0-5]\d$/.test(tvOff));
  const command = created
    ? `curl -fsSL ${origin}/pi/slipnote-tv-setup.sh | sudo bash -s -- '${link}'${tvOn && tvOff && timesOk ? ` --tv-on ${tvOn} --tv-off ${tvOff}` : ""}`
    : "";
  const locked = !isAdmin;
  // The preview is the main screen: its own size and shape once it has reported them.
  const mainScreen = data.displays.find((d) => d.isMain) ?? null;
  const mainSize = mainScreen?.screenW && mainScreen.screenH ? { w: mainScreen.screenW, h: mainScreen.screenH } : null;
  const portrait = mainSize ? mainSize.h > mainSize.w : s.layout !== "landscape";

  return (
    <div className="mx-auto min-h-dvh max-w-md px-5 pb-28 pt-10 md:max-w-2xl md:px-10 md:pt-14 xl:max-w-none xl:pb-14 xl:pt-6">
      {/* Phones and small windows: one column. Wide screens: the preview stays put on the left
          while the settings scroll beside it, in two columns when there is room for both. The
          two columns split the cards in page order, so keyboard and screen-reader order match. */}
      <div className={`xl:grid xl:grid-rows-[auto_1fr] xl:items-start xl:gap-x-8 ${portrait ? "xl:grid-cols-[minmax(20rem,30rem)_minmax(0,1fr)]" : "xl:grid-cols-[minmax(0,1fr)_minmax(28rem,1fr)]"}`}>
      <header className="xl:col-start-2 xl:row-start-1">
      <h1 className="text-[26px] font-semibold tracking-tight">TV hub</h1>
      <p className="mt-1 text-sm text-[var(--muted)]">
        A wall screen with your calendars, the weather and family photos. Everything is set here, so the TV never needs touching.
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        {isAdmin ? (
          <button
            type="button"
            className="rounded-lg border border-[var(--line)] px-3 py-1.5 text-sm"
            onClick={() =>
              clientApi
                .reloadHubScreens()
                .then(() => setMsg("Every TV will reload within a minute."))
                .catch((e) => setMsg(e.message))
            }
          >
            Reload TVs
          </button>
        ) : null}
      </div>
      {locked ? <p className="mt-3 text-xs text-[var(--muted)]">Only an admin can change these settings. You can add photos.</p> : null}
      {msg ? <p className="mt-3 rounded-lg bg-amber-500/10 px-3 py-2 text-sm text-amber-300" role="status">{msg}</p> : null}
      </header>

      <aside className={`xl:sticky xl:top-6 xl:col-start-1 xl:row-span-2 xl:row-start-1 ${portrait ? "xl:flex xl:h-[calc(100dvh-3rem)] xl:flex-col" : ""}`}>
      <section className={`${card} mt-6 xl:mt-0 ${portrait ? "xl:flex xl:min-h-0 xl:flex-1 xl:flex-col" : ""}`} aria-label="Preview">
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-medium">Preview</h2>
          <a href="/hub" target="_blank" rel="noopener" className="text-sm text-amber-400 underline-offset-2 hover:underline">
            Open full size ↗
          </a>
        </div>
        <p className="mt-1 text-xs text-[var(--muted)]">
          {mainScreen
            ? `${mainScreen.name}, the main screen${mainSize ? ` (${mainSize.w}×${mainSize.h})` : ""}, as it shows right now.`
            : "What the TV shows right now."}{" "}
          It updates when you change something here.
        </p>
        <HubPreview key={`${previewKey}-${wide ? "w" : "n"}`} portrait={portrait} fill={wide && portrait} full={wide && !portrait} size={mainSize} />
      </section>
      </aside>

      <div className={`flex flex-col xl:col-start-2 xl:row-start-2 ${portrait ? "min-[1600px]:grid min-[1600px]:grid-cols-2 min-[1600px]:items-start min-[1600px]:gap-x-6" : ""}`}>
      <div className={`contents ${portrait ? "min-[1600px]:block" : ""}`}>
      <FoldCard title="Calendars">
        <p className="mt-1 text-xs text-[var(--muted)]">
          Tap a dot to pick any colour, choose which ones show on the TV, and add more from your Google accounts.
        </p>
        <div className="mt-2 flex items-center justify-between gap-4 border-b border-[var(--line)] py-2 text-sm">
          <span className="flex items-center gap-3">
            {!locked ? (
              <ColorPicker label="today" value={s.todayColor} fallback="#f59e0b" onChange={(todayColor) => void save({ todayColor })} />
            ) : (
              <span className="block h-6 w-6 rounded-full border-2 border-white/30" style={{ background: s.todayColor || "#f59e0b" }} aria-hidden />
            )}
            <span>
              <span className="block text-[15px]">Today&rsquo;s colour</span>
              <span className="block text-xs text-[var(--muted)]">Outlines today&rsquo;s box on the month grid, with its name and date</span>
            </span>
          </span>
          {!locked && s.todayColor ? (
            <button type="button" className="shrink-0 text-xs text-[var(--muted)] underline-offset-2 hover:underline" onClick={() => void save({ todayColor: "" })}>
              Reset
            </button>
          ) : null}
        </div>
        {calendars.length ? (
          <ul className="mt-2 divide-y divide-[var(--line)] text-sm">
            {calendars.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
                <ColorPicker
                  label={c.label}
                  value={c.color ?? ""}
                  fallback={c.tvColor ?? HUB_PALETTE[0]!}
                  onChange={(color) => patchCalendar(c, "color", color, "Colour saved. The TV updates within a minute.")}
                />
                <span className="min-w-0 flex-1 truncate">{c.label}</span>
                <select
                  aria-label={`What ${c.label} is`}
                  className="shrink-0 rounded-lg border border-[var(--line)] bg-[var(--background)] px-1.5 py-1 text-xs"
                  value={c.hubKind ?? ""}
                  onChange={(e) => {
                    const hubKind = e.target.value as "" | "lunch" | "school";
                    patchCalendar(c, "hubKind", hubKind, "Saved. The TV updates within a minute.");
                  }}
                >
                  <option value="">Events</option>
                  <option value="school">School calendar</option>
                  <option value="lunch">Lunch menu</option>
                </select>
                {c.visibility === "PRIVATE" ? (
                  <span className="shrink-0 text-xs text-[var(--muted)]">Private, not on TV</span>
                ) : (
                  <button
                    type="button"
                    className={`shrink-0 rounded-lg border px-2 py-1 text-xs ${(c.showOnHub ?? true) ? "border-amber-500/60 text-amber-300" : "border-[var(--line)] text-[var(--muted)]"}`}
                    aria-pressed={c.showOnHub ?? true}
                    onClick={() => {
                      patchCalendar(c, "showOnHub", !(c.showOnHub ?? true), "Saved. The TV updates within a minute.");
                    }}
                  >
                    {(c.showOnHub ?? true) ? "On TV" : "Not on TV"}
                  </button>
                )}
                {c.type === "GOOGLE" ? (
                  <div className="basis-full pl-9">
                    <GoogleCalendarPicker sourceId={c.id} onAdded={() => void reloadCalendars()} />
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-2 text-sm text-[var(--muted)]">No calendars yet.</p>
        )}
        <div className="mt-3 flex flex-wrap items-center gap-3 border-t border-[var(--line)] pt-3 text-sm">
          <AddGoogleCalendar
            googleSignIn={googleSignIn}
            onAdded={async (name) => {
              await reloadCalendars();
              setMsg(`${name} added. The TV shows it within a minute.`);
            }}
          />
          <Link href="/tv-hub/school-calendar" className="rounded-lg bg-amber-500 px-3 py-1.5 font-medium text-stone-950">
            Add a school calendar (PDF)
          </Link>
          <Link href="/today" className="rounded-lg border border-[var(--line)] px-3 py-1.5 hover:bg-[var(--background)]">
            Manage all calendars →
          </Link>
          <span className="basis-full text-xs text-[var(--muted)]">Manage all calendars is where you add iCal links, test a calendar or remove one.</span>
        </div>
      </FoldCard>
      {isAdmin ? (
        <FoldCard title="Screens">
          <ul className="mt-2 divide-y divide-[var(--line)] text-sm">
            {data.displays.map((d) => (
              <li key={d.id} className="py-2">
                <div className="flex items-center justify-between gap-3">
                <span>
                  {d.name}
                  {d.isMain ? (
                    <span className="ml-2 rounded-full bg-amber-400/90 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-stone-950">Main</span>
                  ) : null}
                  <span className="block text-xs text-[var(--muted)]">
                    {ago(d.lastSeenAt)}
                    {d.isMain
                      ? " · uses the settings on this page"
                      : Object.keys(d.overrides ?? {}).length
                        ? " · own settings"
                        : " · matches the main settings"}
                  </span>
                </span>
                <span className="flex items-center gap-3">
                {!d.isMain ? (
                  <button
                    type="button"
                    className="text-xs text-amber-400"
                    onClick={() => {
                      const own = Object.keys(d.overrides ?? {}).length > 0;
                      if (!window.confirm(`Make ${d.name} the main screen?${own ? " Its own settings become the TV hub settings on this page." : ""}`)) return;
                      const others = data.displays.some((x) => x.id !== d.id && Object.keys(x.overrides ?? {}).length > 0);
                      const matchOthers = others && window.confirm("Make every other screen match it too? (Cancel keeps their own settings.)");
                      clientApi
                        .makeMainHubDisplay(d.id, matchOthers)
                        .then(() => {
                          setMsg(`${d.name} is the main screen.`);
                          return load();
                        })
                        .catch((e) => setMsg(e.message));
                    }}
                  >
                    Make main
                  </button>
                ) : null}
                <button
                  type="button"
                  className="text-xs text-amber-400"
                  onClick={() => setReconnecting(reconnecting === d.id ? null : d.id)}
                >
                  {reconnecting === d.id ? "Cancel" : "Reconnect"}
                </button>
                {!d.isMain ? (
                  <button
                    type="button"
                    className="text-xs text-amber-400"
                    onClick={() => setOpenScreen(openScreen === d.id ? null : d.id)}
                  >
                    {openScreen === d.id ? "Close" : "Customize"}
                  </button>
                ) : null}
                <button
                  type="button"
                  className="text-xs text-[var(--muted)]"
                  onClick={() => {
                    if (!window.confirm(`Remove ${d.name}? It stops showing SlipNote within a minute.`)) return;
                    clientApi.removeHubDisplay(d.id).then(load).catch((e) => setMsg(e.message));
                  }}
                >
                  Remove
                </button>
                </span>
                </div>
                {reconnecting === d.id ? (
                  <div className="mt-3 space-y-2 rounded-xl border border-[var(--line)] p-3">
                    <p className="text-xs text-[var(--muted)]">
                      Screen closed or lost? On it, open your SlipNote address with <b>/tv</b> on the end. If it shows a code, type it here: it
                      comes back as {d.name}, with its own settings.
                    </p>
                    <ConnectScreen
                      reconnect={{ id: d.id, name: d.name }}
                      onConnected={() => {
                        setReconnecting(null);
                        void load();
                      }}
                    />
                  </div>
                ) : null}
                {openScreen === d.id && !d.isMain ? (
                  <ScreenSettings
                    display={d}
                    onSaved={(nd) => setData((cur) => (cur ? { ...cur, displays: cur.displays.map((x) => (x.id === nd.id ? nd : x)) } : cur))}
                  />
                ) : null}
              </li>
            ))}
            {data.displays.length === 0 ? <li className="py-2 text-[var(--muted)]">No screens yet.</li> : null}
          </ul>

          <div className="mt-4 space-y-3 border-t border-[var(--line)] pt-4">
            <Link href="/tv-hub/setup" className="block rounded-xl bg-amber-500 px-4 py-3 text-center font-semibold text-stone-950">
              Set up a new screen
            </Link>
            <p className="text-xs text-[var(--muted)]">Step by step, for a Raspberry Pi, a smart TV, a Fire TV Stick or a tablet.</p>
            <details>
              <summary className="cursor-pointer text-sm font-medium">Connect a screen (it shows a code)</summary>
              <div className="mt-3">
                <ConnectScreen onConnected={() => void load()} />
              </div>
            </details>
            <details>
              <summary className="cursor-pointer text-sm text-[var(--muted)]">Advanced: make a screen link by hand</summary>
          {created ? (
              <div className="mt-4 space-y-3 border-t border-[var(--line)] pt-4 text-sm">
                <p className="font-medium">{created.display.name} is ready. Copy these now: the link is only shown once.</p>
                <div>
                  <p className="text-xs text-[var(--muted)]">
                    <b>Raspberry Pi:</b> on a fresh Raspberry Pi OS Lite card, sign in on the Pi and paste this one line. It installs everything,
                    locks the memory card so it can&apos;t wear out, and restarts into SlipNote.
                  </p>
                  <div className="mt-2 grid grid-cols-2 gap-2">
                    <label className="text-xs text-[var(--muted)]">
                      Turn TV on (optional)
                      <input className={input} placeholder="05:30" value={tvOn} onChange={(e) => setTvOn(e.target.value.trim())} />
                    </label>
                    <label className="text-xs text-[var(--muted)]">
                      Turn TV off (optional)
                      <input className={input} placeholder="00:00" value={tvOff} onChange={(e) => setTvOff(e.target.value.trim())} />
                    </label>
                  </div>
                  {!timesOk ? <p className="mt-1 text-xs text-rose-400">Fill in both times, like 05:30 and 00:00.</p> : null}
                  <p className="mt-1 text-xs text-[var(--muted)]">Only works if the TV supports HDMI-CEC. Leave empty to keep using your timer.</p>
                  <textarea ref={piLine} readOnly className={`${input} mt-2 h-24 font-mono text-xs`} value={command} onFocus={(e) => e.currentTarget.select()} />
                  <button
                    type="button"
                    className="mt-1 text-xs text-amber-400"
                    onClick={() =>
                      void copyText(command).then((ok) => {
                        if (ok) setMsg("Copied.");
                        else {
                          selectText(piLine.current);
                          setMsg("This browser won't copy here. The line is selected: copy it with Ctrl+C (or press and hold).");
                        }
                      })
                    }
                  >
                    Copy the Pi line
                  </button>
                </div>
                <div>
                  <p className="text-xs text-[var(--muted)]">
                    <b>Tablet, smart TV browser or laptop:</b> open this link and make the browser full screen.
                  </p>
                  <input readOnly className={`${input} mt-1 font-mono text-xs`} value={link} onFocus={(e) => e.currentTarget.select()} />
                </div>
                <button type="button" className="text-xs text-[var(--muted)]" onClick={() => setCreated(null)}>
                  Done
                </button>
              </div>
            ) : (
              <div className="mt-4 flex gap-2 border-t border-[var(--line)] pt-4">
                <input className={input} value={newName} onChange={(e) => setNewName(e.target.value)} aria-label="Screen name" />
                <button
                  type="button"
                  className="shrink-0 rounded-lg bg-amber-500 px-3 py-2 text-sm font-medium text-stone-950"
                  onClick={() =>
                    clientApi
                      .addHubDisplay(newName)
                      .then(async (r) => {
                        setCreated(r);
                        await load();
                      })
                      .catch((e) => setMsg(e.message))
                  }
                >
                  Add a screen
                </button>
              </div>
            )}
            </details>
          </div>
        </FoldCard>
      ) : null}
      <FoldCard title="What it shows">
        <div className="divide-y divide-[var(--line)]">
          <Toggle label="Photos" checked={s.showPhotos} disabled={locked} onChange={(v) => save({ showPhotos: v })} />
          <Toggle
            label="Calendars"
            hint="Shared calendars only. Pick which ones and their colours on the Today page."
            checked={s.showCalendar}
            disabled={locked}
            onChange={(v) => save({ showCalendar: v })}
          />
          <Toggle
            label="Weather"
            hint={data.weatherPlace ? `For ${data.weatherPlace}` : "Add your address in Settings first."}
            checked={s.showWeather}
            disabled={locked}
            onChange={(v) => save({ showWeather: v })}
          />
          {/* The Month grid look keeps the screen clean: no checklist there. Say so rather than look broken. */}
          <Toggle
            label="To-dos"
            hint={s.style === "classic" ? "Today's and overdue tasks. Not shown on the Month grid look (Big print and Photo frame show them)." : "Today's and overdue tasks from shared lists"}
            checked={s.showTodos}
            disabled={locked}
            onChange={(v) => save({ showTodos: v })}
          />
          <Toggle
            label="Shopping list"
            hint={s.style === "classic" ? "Not shown on the Month grid look" : "Shown as a checklist"}
            checked={s.showShopping}
            disabled={locked}
            onChange={(v) => save({ showShopping: v })}
          />
          <Toggle label="Kids' chores" hint={s.style === "classic" ? "Not shown on the Month grid look" : undefined} checked={s.showChores} disabled={locked} onChange={(v) => save({ showChores: v })} />
          <Toggle label="Dinner" hint="Each day's dinner from the meal planner" checked={s.showDinner} disabled={locked} onChange={(v) => save({ showDinner: v })} />
          <label className="flex items-center justify-between gap-4 py-2">
            <span>
              <span className="block text-[15px]">Screen shape</span>
              <span className="block text-xs text-[var(--muted)]">Automatic follows how the TV is mounted</span>
            </span>
            <select className="rounded-lg border border-[var(--line)] bg-[var(--background)] px-2 py-1 text-sm" disabled={locked} value={s.layout} onChange={(e) => save({ layout: e.target.value as "auto" | "portrait" | "landscape" })}>
              <option value="auto">Automatic</option>
              <option value="portrait">Tall (TV on its side)</option>
              <option value="landscape">Wide</option>
            </select>
          </label>
          <div className="py-2">
            <span className="block text-[15px]">Look</span>
            <span className="block text-xs text-[var(--muted)]">On a wide screen, Big print and Photo frame show the wide layout (photo, today, and a row of days).</span>
            <div className="mt-2 grid gap-2">
              {(
                [
                  ["classic", "Month grid", "Photo fills the screen, with the weeks of calendar and each day's weather floating over it."],
                  ["agenda", "Big print", "Photo and clock on top, then the coming days as a large, easy-to-read list."],
                  ["frame", "Photo frame", "The photo fills the screen, with one card for the next events and the forecast."],
                ] as const
              ).map(([value, title, hint]) => (
                <label
                  key={value}
                  className={`flex cursor-pointer gap-3 rounded-xl border p-3 ${s.style === value ? "border-amber-500" : "border-[var(--line)]"}`}
                >
                  <input type="radio" name="hub-style" className="mt-1 accent-amber-500" disabled={locked} checked={s.style === value} onChange={() => save({ style: value })} />
                  <span>
                    <span className="block text-sm font-medium">{title}</span>
                    <span className="block text-xs text-[var(--muted)]">{hint}</span>
                  </span>
                </label>
              ))}
            </div>
          </div>
          <label className="flex items-center justify-between gap-4 py-2">
            <span>
              <span className="block text-[15px]">Weeks of calendar (month grid)</span>
              <span className="block text-xs text-[var(--muted)]">The most it shows. A busy week makes it show fewer, so nothing gets cut off.</span>
            </span>
            <select className="rounded-lg border border-[var(--line)] bg-[var(--background)] px-2 py-1 text-sm" disabled={locked} value={s.calendarWeeks} onChange={(e) => save({ calendarWeeks: Number(e.target.value) })}>
              {[1, 2, 3, 4, 5, 6].map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </label>
          <label className="flex items-center justify-between gap-4 py-2">
            <span>
              <span className="block text-[15px]">Calendar text size</span>
              <span className="block text-xs text-[var(--muted)]">
                Bigger text shows fewer weeks when a day is busy. On a tall TV, XL shows the Big print list.
              </span>
            </span>
            <select
              className="rounded-lg border border-[var(--line)] bg-[var(--background)] px-2 py-1 text-sm"
              disabled={locked}
              value={s.calendarTextSize}
              onChange={(e) => save({ calendarTextSize: e.target.value as "xs" | "small" | "medium" | "large" | "xl" })}
            >
              <option value="xs">Extra small</option>
              <option value="small">Small</option>
              <option value="medium">Medium</option>
              <option value="large">Large</option>
              <option value="xl">XL</option>
            </select>
          </label>
          <label className="flex items-center justify-between gap-4 py-2">
            <span className="text-[15px]">Days of calendar (wide screen)</span>
            <select className="rounded-lg border border-[var(--line)] bg-[var(--background)] px-2 py-1 text-sm" disabled={locked} value={s.calendarDays} onChange={(e) => save({ calendarDays: Number(e.target.value) })}>
              {[3, 5, 7, 8, 10, 14].map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </label>
        </div>
        <p className="mt-2 text-xs">
          <Link href="/today" className="text-amber-400">
            Calendars and colours
          </Link>
          {" · "}
          <Link href="/settings" className="text-amber-400">
            Weather address
          </Link>
        </p>
      </FoldCard>
      <FoldCard title="School">
        <p className="mt-1 text-xs text-[var(--muted)]">
          The school menu shows on each day. Find your school on MealViewer and paste the link to its page. Early release and no-school days are
          spotted from your calendars (events like &ldquo;Early Release&rdquo; or &ldquo;No School&rdquo;) and marked on the day. Set the
          school&rsquo;s own calendar to &ldquo;School calendar&rdquo; under Calendar colours so &ldquo;Winter Break&rdquo; and &ldquo;Half Day&rdquo; count too.
        </p>
        <label className="mt-3 block text-sm">
          MealViewer school link
          <input
            className={`${input} mt-1`}
            disabled={locked}
            placeholder="https://schools.mealviewer.com/school/YourSchool"
            value={schoolUrl}
            onChange={(e) => setSchoolUrl(e.target.value)}
          />
        </label>
        {!locked ? (
          <div className="mt-2 flex gap-2">
            <button type="button" className="rounded-lg bg-amber-500 px-3 py-1.5 text-sm font-medium text-stone-950" onClick={() => save({ schoolMenuUrl: schoolUrl.trim() })}>
              Save and check
            </button>
            {s.schoolMenuUrl ? (
              <button type="button" className="rounded-lg border border-[var(--line)] px-3 py-1.5 text-sm" onClick={() => { setSchoolUrl(""); void save({ schoolMenuUrl: "" }); }}>
                Remove
              </button>
            ) : null}
          </div>
        ) : null}
        <div className="mt-3 flex gap-5 text-sm">
          {(["lunch", "breakfast"] as const).map((meal) => {
            const chosen = s.schoolMeals.split(",").filter(Boolean);
            const on = chosen.includes(meal);
            return (
              <label key={meal} className="flex items-center gap-2">
                <input
                  type="checkbox"
                  className="h-5 w-5 accent-amber-500"
                  disabled={locked}
                  checked={on}
                  onChange={(e) => {
                    const next = (["lunch", "breakfast"] as const).filter((m) => (m === meal ? e.target.checked : chosen.includes(m)));
                    void save({ schoolMeals: next.join(",") });
                  }}
                />
                {meal === "lunch" ? "Lunch" : "Breakfast"}
              </label>
            );
          })}
        </div>
        <p className="mt-2 text-xs text-[var(--muted)]">
          School not on MealViewer? If its menu is a calendar, connect it on the Today page and set it to &ldquo;Lunch menu&rdquo; under Calendar colours.
        </p>
      </FoldCard>
      </div>
      <div className={`contents ${portrait ? "min-[1600px]:block" : ""}`}>
      <FoldCard title="Guest Wi-Fi" alert={s.showWifi && (!s.wifiSsid || (s.wifiSecurity !== "nopass" && !s.wifiPasswordSet))}>
        <p className="mt-1 text-xs text-[var(--muted)]">
          A QR code guests can scan with their phone camera to join. It moves to a new spot on the screen every 10 minutes so it can&rsquo;t burn
          in. The password is stored encrypted and never shown again here.
        </p>
        <Toggle label="Show on the TV" checked={s.showWifi} disabled={locked} onChange={(v) => save({ showWifi: v })} />
        <label className="mt-1 block text-sm">
          Network name
          <input className={`${input} mt-1`} disabled={locked} maxLength={32} value={wifiSsid} onChange={(e) => setWifiSsid(e.target.value)} />
        </label>
        {s.wifiSecurity !== "nopass" ? (
          <label className="mt-2 block text-sm">
            Password
            <input
              className={`${input} mt-1`}
              disabled={locked}
              type="password"
              autoComplete="new-password"
              maxLength={63}
              placeholder={s.wifiPasswordSet ? "Saved. Type a new one to change it." : ""}
              value={wifiPassword}
              onChange={(e) => setWifiPassword(e.target.value)}
            />
          </label>
        ) : null}
        <label className="mt-2 flex items-center justify-between gap-4 text-sm">
          <span>Security</span>
          <select
            className="rounded-lg border border-[var(--line)] bg-[var(--background)] px-2 py-1 text-sm"
            disabled={locked}
            value={s.wifiSecurity}
            onChange={(e) => save({ wifiSecurity: e.target.value as "WPA" | "WEP" | "nopass" })}
          >
            <option value="WPA">WPA / WPA2 / WPA3 (most networks)</option>
            <option value="WEP">WEP (old)</option>
            <option value="nopass">No password</option>
          </select>
        </label>
        <Toggle label="Hidden network" checked={s.wifiHidden} disabled={locked} onChange={(v) => save({ wifiHidden: v })} />
        {!locked ? (
          <button
            type="button"
            className="mt-2 rounded-lg bg-amber-500 px-3 py-1.5 text-sm font-medium text-stone-950"
            onClick={() => {
              void save({ wifiSsid: wifiSsid.trim(), ...(wifiPassword ? { wifiPassword } : {}) }, "Wi-Fi saved. The TV updates within a minute.").then((ok) => {
                if (ok) setWifiPassword("");
              });
            }}
          >
            Save Wi-Fi
          </button>
        ) : null}
        {s.showWifi && (!s.wifiSsid || (s.wifiSecurity !== "nopass" && !s.wifiPasswordSet)) ? (
          <p className="mt-2 text-xs text-amber-300">Add the network name{s.wifiSecurity !== "nopass" ? " and password" : ""} to show the code.</p>
        ) : null}
      </FoldCard>
      <CamsSettings s={s} locked={locked} save={save} />
      <PresenceSettings s={s} locked={locked} save={save} />
      <FoldCard title="Photos" alert={Boolean(data.photos.driveError && s.driveFolderUrl)}>
        <p className="mt-1 text-xs text-[var(--muted)]">
          {data.photos.driveCount} from Google Drive · {photosLoaded ? photos.length : data.photos.uploadCount} uploaded
          {data.photos.driveError && s.driveFolderUrl ? <span className="block text-rose-400">{data.photos.driveError}</span> : null}
        </p>
        <label className="mt-3 block text-sm">
          Google Drive folder link
          <span className="block text-xs text-[var(--muted)]">
            In Google Drive: the folder, Share, General access, &quot;Anyone with the link&quot;, then Copy link. New photos show up on their own.
          </span>
          <input className={`${input} mt-1`} disabled={locked} placeholder="https://drive.google.com/drive/folders/…" value={drive} onChange={(e) => setDrive(e.target.value)} />
        </label>
        {!locked ? (
          <button type="button" className="mt-2 rounded-lg border border-amber-500/50 px-3 py-1.5 text-sm" onClick={() => save({ driveFolderUrl: drive })}>
            Save and check the folder
          </button>
        ) : null}

        <div className="mt-4 border-t border-[var(--line)] pt-4">
          <p className="text-sm">Or upload photos from this phone</p>
          <input ref={fileRef} type="file" accept="image/*" multiple className="mt-2 block text-sm" disabled={uploading} onChange={(e) => void upload(e.target.files)} />
          {uploading ? <p className="mt-1 text-xs text-[var(--muted)]">Uploading…</p> : null}
          {photoError ? (
            <p className="mt-2 text-xs text-rose-400">
              {photoError}{" "}
              <button type="button" className="underline" onClick={() => void loadPhotos()}>
                Try again
              </button>
            </p>
          ) : null}
          {photos.length > 0 ? (
            <ul className="mt-3 grid grid-cols-4 gap-2">
              {photos.slice(0, photosShown).map((p) => (
                <li key={p.id} className="relative">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={`/api/hub/photo/${p.ref}`} alt="" className="aspect-square w-full rounded-md object-cover" loading="lazy" />
                  <button
                    type="button"
                    aria-label="Remove photo"
                    className="absolute right-1 top-1 rounded-full bg-black/70 px-1.5 text-xs"
                    onClick={() =>
                      clientApi
                        .removeHubPhoto(p.id)
                        .then(() => {
                          setPreviewKey((k) => k + 1);
                          return loadPhotos();
                        })
                        .catch((e) => setMsg(e.message))
                    }
                  >
                    ✕
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
          {photos.length > photosShown ? (
            <button type="button" className="mt-2 text-xs text-amber-400" onClick={() => setPhotosShown((n) => n + 40)}>
              Show more ({photos.length - photosShown} more)
            </button>
          ) : null}
        </div>

        <div className="mt-4 divide-y divide-[var(--line)] border-t border-[var(--line)]">
          <label className="flex items-center justify-between gap-4 py-2">
            <span className="text-[15px]">Each photo stays up</span>
            <select className="rounded-lg border border-[var(--line)] bg-[var(--background)] px-2 py-1 text-sm" disabled={locked} value={s.photoSeconds} onChange={(e) => save({ photoSeconds: Number(e.target.value) })}>
              {[10, 15, 20, 30, 45, 60, 120, 300, 600].map((n) => (
                <option key={n} value={n}>
                  {n < 60 ? `${n} seconds` : `${n / 60} minute${n === 60 ? "" : "s"}`}
                </option>
              ))}
            </select>
          </label>
          <label className="flex items-center justify-between gap-4 py-2">
            <span className="text-[15px]">Photo shape</span>
            <select className="rounded-lg border border-[var(--line)] bg-[var(--background)] px-2 py-1 text-sm" disabled={locked} value={s.photoFit} onChange={(e) => save({ photoFit: e.target.value as "cover" | "contain" })}>
              <option value="cover">Fill the frame (trims edges)</option>
              <option value="contain">Whole photo (bars at the sides)</option>
            </select>
          </label>
        </div>
      </FoldCard>
      <FoldCard title="Burn-in protection">
        <p className="mt-1 text-xs text-[var(--muted)]">Keeps a TV that is on all day from getting shapes stuck on it.</p>
        <div className="mt-2 divide-y divide-[var(--line)]">
          <Toggle label="Nudge the layout" hint="Moves everything a few pixels every 3 minutes. You won't notice it." checked={s.pixelShift} disabled={locked} onChange={(v) => save({ pixelShift: v })} />
          <label className="flex items-center justify-between gap-4 py-2">
            <span>
              <span className="block text-[15px]">Swap photo and calendar sides</span>
              <span className="block text-xs text-[var(--muted)]">So no edge always shows the same thing</span>
            </span>
            <select className="rounded-lg border border-[var(--line)] bg-[var(--background)] px-2 py-1 text-sm" disabled={locked} value={s.swapHours} onChange={(e) => save({ swapHours: Number(e.target.value) })}>
              <option value={0}>Never</option>
              {[1, 2, 3, 4, 6, 12].map((n) => (
                <option key={n} value={n}>
                  Every {n} hour{n === 1 ? "" : "s"}
                </option>
              ))}
            </select>
          </label>
          <label className="flex items-center justify-between gap-4 py-2">
            <span>
              <span className="block text-[15px]">Photo break</span>
              <span className="block text-xs text-[var(--muted)]">Full-screen photos at the top of each hour</span>
            </span>
            <select className="rounded-lg border border-[var(--line)] bg-[var(--background)] px-2 py-1 text-sm" disabled={locked} value={s.photoBreakMinutes} onChange={(e) => save({ photoBreakMinutes: Number(e.target.value) })}>
              <option value={0}>Off</option>
              {[1, 2, 3, 5, 10, 15].map((n) => (
                <option key={n} value={n}>
                  {n} minute{n === 1 ? "" : "s"}
                </option>
              ))}
            </select>
          </label>
          <div className="py-2">
            <span className="block text-[15px]">Night mode</span>
            <span className="block text-xs text-[var(--muted)]">Between these times the screen goes dark. Same start and end turns it off.</span>
            <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
              <NightTime label="Night mode starts" value={s.quietStart} disabled={locked} onSave={(v) => save({ quietStart: v })} />
              <NightTime label="Night mode ends" value={s.quietEnd} disabled={locked} onSave={(v) => save({ quietEnd: v })} />
              <select className={`${input} col-span-2 sm:col-span-1`} disabled={locked} value={s.quietMode} onChange={(e) => save({ quietMode: e.target.value as "clock" | "black" })} aria-label="Night mode shows">
                <option value="clock">Dim clock</option>
                <option value="black">Black</option>
              </select>
            </div>
          </div>
        </div>
      </FoldCard>
      </div>
      </div>
      </div>
    </div>
  );
}

const UPLOAD_LIMIT = 8 * 1024 * 1024;

/** A photo over 8 MB is redrawn at 2560 px as a JPEG. If the browser can't read it, send it as is. */
async function shrinkForUpload(file: File): Promise<Blob> {
  if (file.size <= UPLOAD_LIMIT || typeof createImageBitmap !== "function") return file;
  try {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, 2560 / Math.max(bmp.width, bmp.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bmp.width * scale);
    canvas.height = Math.round(bmp.height * scale);
    canvas.getContext("2d")!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    bmp.close();
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.9));
    return blob ?? file;
  } catch {
    return file;
  }
}
