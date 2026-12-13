"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { ColorPicker } from "@/components/hub/ColorPicker";
import { HUB_PALETTE } from "@/lib/hub/screen-care";
import {
  clientApi,
  setCsrfToken,
  type CalendarSourceWire,
  type HubDisplayWire,
  type HubSettingsResponse,
  type HubSettingsWire,
} from "@/lib/client-api";

const card = "rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-4";
const input = "w-full rounded-lg border border-[var(--line)] bg-[var(--background)] px-3 py-2 text-sm";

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

/** The hub page in a small frame, drawn at TV size and scaled down to fit. */
function HubPreview({ portrait }: { portrait: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const tvW = portrait ? 1080 : 1920;
  const tvH = portrait ? 1920 : 1080;
  // A tall TV preview is kept narrower so it doesn't take the whole phone screen.
  const maxW = portrait ? 300 : 640;
  const w = Math.min(width, maxW);
  const scale = w / tvW;
  return (
    <div ref={box} className="mt-3 w-full">
      <a
        href="/hub"
        target="_blank"
        rel="noopener"
        aria-label="Open the TV preview full size"
        className="relative mx-auto block overflow-hidden rounded-xl border border-[var(--line)] bg-black"
        style={{ width: w || "100%", height: w ? tvH * scale : 200 }}
      >
        {w ? (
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

function ago(iso: string | null): string {
  if (!iso) return "not connected yet";
  const mins = Math.round((Date.now() - new Date(iso).getTime()) / 60_000);
  if (mins < 10) return "on now";
  if (mins < 120) return `last seen ${mins} minutes ago`;
  return `last seen ${new Date(iso).toLocaleString()}`;
}

export default function TvHubPage() {
  const [data, setData] = useState<HubSettingsResponse | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [newName, setNewName] = useState("Living room TV");
  const [created, setCreated] = useState<{ display: HubDisplayWire; token: string } | null>(null);
  const [tvOn, setTvOn] = useState("");
  const [tvOff, setTvOff] = useState("");
  const [drive, setDrive] = useState("");
  const [uploading, setUploading] = useState(false);
  const [photos, setPhotos] = useState<{ id: string; ref: string }[]>([]);
  const fileRef = useRef<HTMLInputElement>(null);
  const [calendars, setCalendars] = useState<CalendarSourceWire[]>([]);
  // Bumped after each change so the preview below reloads and shows it.
  const [previewKey, setPreviewKey] = useState(0);

  const load = useCallback(async () => {
    const me = await clientApi.me();
    if (me.csrfToken) setCsrfToken(me.csrfToken);
    setIsAdmin(me.user.role === "ADMIN");
    const d = await clientApi.hubSettings();
    setData(d);
    setDrive(d.settings.driveFolderUrl);
    setPhotos((await clientApi.hubPhotos()).photos);
    setCalendars((await clientApi.calendarSources().catch(() => ({ sources: [] }))).sources);
  }, []);

  useEffect(() => {
    const t = setTimeout(() => {
      load().catch(() => {
        window.location.href = "/login";
      });
    }, 0);
    return () => clearTimeout(t);
  }, [load]);

  async function save(patch: Partial<HubSettingsWire>, okText = "Saved. The TV updates within a minute.") {
    setMsg(null);
    try {
      const r = await clientApi.patchHubSettings(patch);
      setData((cur) => (cur ? { ...cur, settings: r.settings } : cur));
      setPreviewKey((k) => k + 1);
      if (r.driveCheck) {
        setMsg(r.driveCheck.error ? r.driveCheck.error : `Found ${r.driveCheck.count} photos in the Google Drive folder.`);
        await load();
      } else setMsg(okText);
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Couldn't save");
    }
  }

  async function upload(files: FileList | null) {
    if (!files?.length) return;
    setUploading(true);
    setMsg(null);
    try {
      // One photo per request, shrunk in the browser when it's large: SlipNote's request filter
      // only passes about 10 MB per request, and a phone photo can be bigger than that.
      const me = await clientApi.me();
      let added = 0;
      const failed: string[] = [];
      for (const original of Array.from(files)) {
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
      }
      setMsg(`Added ${added} photo${added === 1 ? "" : "s"}.${failed.length ? ` ${failed.join(". ")}.` : ""}`);
      await load();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Upload failed");
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  if (!data) return <div className="mx-auto max-w-md px-5 pt-10 text-[var(--muted)]">Loading…</div>;
  const s = data.settings;
  const origin = typeof window !== "undefined" ? window.location.origin : "";
  const link = created ? `${origin}/hub/${created.token}` : "";
  const timesOk = (!tvOn && !tvOff) || (/^\d{1,2}:\d{2}$/.test(tvOn) && /^\d{1,2}:\d{2}$/.test(tvOff));
  const command = created
    ? `curl -fsSL ${origin}/pi/slipnote-tv-setup.sh | sudo bash -s -- '${link}'${tvOn && tvOff && timesOk ? ` --tv-on ${tvOn} --tv-off ${tvOff}` : ""}`
    : "";
  const locked = !isAdmin;

  return (
    <div className="mx-auto min-h-dvh max-w-md px-5 pb-28 pt-10 md:max-w-2xl md:px-10 md:pt-14">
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

      <section className={`${card} mt-6`} aria-label="Preview">
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-medium">Preview</h2>
          <a href="/hub" target="_blank" rel="noopener" className="text-sm text-amber-400 underline-offset-2 hover:underline">
            Open full size ↗
          </a>
        </div>
        <p className="mt-1 text-xs text-[var(--muted)]">What the TV shows right now. It updates when you change something here.</p>
        <HubPreview key={previewKey} portrait={data.settings.layout !== "landscape"} />
      </section>

      <section className={`${card} mt-6`} aria-label="Calendar colours">
        <h2 className="font-medium">Calendar colours</h2>
        <p className="mt-1 text-xs text-[var(--muted)]">
          Tap a dot to pick any colour. These are the calendars you connected; add more on the{" "}
          <Link href="/today" className="underline">
            Today
          </Link>{" "}
          page.
        </p>
        {calendars.length ? (
          <ul className="mt-2 divide-y divide-[var(--line)] text-sm">
            {calendars.map((c, i) => (
              <li key={c.id} className="flex items-center gap-3 py-2">
                <ColorPicker
                  label={c.label}
                  value={c.color ?? ""}
                  fallback={HUB_PALETTE[i % HUB_PALETTE.length]!}
                  onChange={(color) => {
                    setCalendars((cur) => cur.map((x) => (x.id === c.id ? { ...x, color } : x)));
                    clientApi
                      .patchCalendarSource(c.id, { color })
                      .then(() => {
                        setMsg("Colour saved. The TV updates within a minute.");
                        setPreviewKey((k) => k + 1);
                      })
                      .catch((e) => setMsg(e.message));
                  }}
                />
                <span className="min-w-0 flex-1 truncate">{c.label}</span>
                <span className="shrink-0 text-xs text-[var(--muted)]">
                  {c.visibility === "PRIVATE" ? "Private, not on TV" : (c.showOnHub ?? true) ? "On TV" : "Not on TV"}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-2 text-sm text-[var(--muted)]">No calendars yet. Connect one on the Today page.</p>
        )}
      </section>

      {isAdmin ? (
        <section className={`${card} mt-6`} aria-label="Screens">
          <h2 className="font-medium">Screens</h2>
          <ul className="mt-2 divide-y divide-[var(--line)] text-sm">
            {data.displays.map((d) => (
              <li key={d.id} className="flex items-center justify-between gap-3 py-2">
                <span>
                  {d.name}
                  <span className="block text-xs text-[var(--muted)]">{ago(d.lastSeenAt)}</span>
                </span>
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
              </li>
            ))}
            {data.displays.length === 0 ? <li className="py-2 text-[var(--muted)]">No screens yet.</li> : null}
          </ul>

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
                <textarea readOnly className={`${input} mt-2 h-24 font-mono text-xs`} value={command} onFocus={(e) => e.currentTarget.select()} />
                <button type="button" className="mt-1 text-xs text-amber-400" onClick={() => navigator.clipboard?.writeText(command).then(() => setMsg("Copied."))}>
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
        </section>
      ) : null}

      <section className={`${card} mt-6`} aria-label="What the TV shows">
        <h2 className="font-medium">What it shows</h2>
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
          <Toggle label="To-dos" hint="Today's and overdue tasks from shared lists" checked={s.showTodos} disabled={locked} onChange={(v) => save({ showTodos: v })} />
          <Toggle label="Shopping list" hint="Shown as a checklist on a tall screen" checked={s.showShopping} disabled={locked} onChange={(v) => save({ showShopping: v })} />
          <Toggle label="Kids' chores" checked={s.showChores} disabled={locked} onChange={(v) => save({ showChores: v })} />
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
            <span className="block text-[15px]">Look (tall screen)</span>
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
            <span className="text-[15px]">Weeks of calendar (month grid)</span>
            <select className="rounded-lg border border-[var(--line)] bg-[var(--background)] px-2 py-1 text-sm" disabled={locked} value={s.calendarWeeks} onChange={(e) => save({ calendarWeeks: Number(e.target.value) })}>
              {[2, 3, 4, 5, 6].map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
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
      </section>

      <section className={`${card} mt-6`} aria-label="Photos">
        <h2 className="font-medium">Photos</h2>
        <p className="mt-1 text-xs text-[var(--muted)]">
          {data.photos.driveCount} from Google Drive · {data.photos.uploadCount} uploaded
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
          {photos.length > 0 ? (
            <ul className="mt-3 grid grid-cols-4 gap-2">
              {photos.slice(0, 40).map((p) => (
                <li key={p.id} className="relative">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={`/api/hub/photo/${p.ref}`} alt="" className="aspect-square w-full rounded-md object-cover" loading="lazy" />
                  <button
                    type="button"
                    aria-label="Remove photo"
                    className="absolute right-1 top-1 rounded-full bg-black/70 px-1.5 text-xs"
                    onClick={() => clientApi.removeHubPhoto(p.id).then(load).catch((e) => setMsg(e.message))}
                  >
                    ✕
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
        </div>

        <div className="mt-4 divide-y divide-[var(--line)] border-t border-[var(--line)]">
          <label className="flex items-center justify-between gap-4 py-2">
            <span className="text-[15px]">Each photo stays up</span>
            <select className="rounded-lg border border-[var(--line)] bg-[var(--background)] px-2 py-1 text-sm" disabled={locked} value={s.photoSeconds} onChange={(e) => save({ photoSeconds: Number(e.target.value) })}>
              {[10, 15, 20, 30, 45, 60, 120, 300].map((n) => (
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
      </section>

      <section className={`${card} mt-6`} aria-label="Screen care">
        <h2 className="font-medium">Burn-in protection</h2>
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
              <input type="time" className={input} disabled={locked} defaultValue={s.quietStart} onBlur={(e) => e.target.value && save({ quietStart: e.target.value })} aria-label="Night mode starts" />
              <input type="time" className={input} disabled={locked} defaultValue={s.quietEnd} onBlur={(e) => e.target.value && save({ quietEnd: e.target.value })} aria-label="Night mode ends" />
              <select className={`${input} col-span-2 sm:col-span-1`} disabled={locked} value={s.quietMode} onChange={(e) => save({ quietMode: e.target.value as "clock" | "black" })} aria-label="Night mode shows">
                <option value="clock">Dim clock</option>
                <option value="black">Black</option>
              </select>
            </div>
          </div>
        </div>
      </section>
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
