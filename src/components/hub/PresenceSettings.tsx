"use client";

import type { HubSettingsWire } from "@/lib/client-api";

const card = "rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-4";
const select = "rounded-lg border border-[var(--line)] bg-[var(--background)] px-2 py-1 text-sm";

type Save = (patch: Partial<HubSettingsWire>, okText?: string) => Promise<boolean>;

/** TV hub settings: wake on motion (webcam) and the screensaver shown when nobody is around. */
export function PresenceSettings({ s, locked, save }: { s: HubSettingsWire; locked: boolean; save: Save }) {
  return (
    <section className={`${card} mt-6`} aria-label="Wake when someone is near">
      <h2 className="font-medium">Wake when someone is near</h2>
      <p className="mt-1 text-xs text-[var(--muted)]">
        With a webcam on the TV box (or a tablet&rsquo;s own camera in Fully Kiosk Browser), the calendar shows when someone walks by. After a
        while with nobody around, the screen becomes a photo frame. The camera picture is only looked at on the screen itself, as a tiny grey
        image; nothing is recorded or sent anywhere.
      </p>
      <label className="mt-3 flex items-center gap-3 text-sm">
        <input
          type="checkbox"
          className="h-5 w-5 accent-amber-500"
          checked={s.presenceEnabled}
          disabled={locked}
          onChange={(e) => void save({ presenceEnabled: e.target.checked })}
        />
        <span>Use a camera to wake the screen</span>
      </label>
      <label className="mt-3 flex items-center justify-between gap-4 text-sm">
        <span>Photo frame after nobody is seen for</span>
        <select
          className={select}
          disabled={locked || !s.presenceEnabled}
          value={s.presenceIdleMinutes}
          onChange={(e) => void save({ presenceIdleMinutes: Number(e.target.value) })}
        >
          {[1, 5, 10, 15, 20, 30, 45, 60].map((n) => (
            <option key={n} value={n}>
              {n} minute{n === 1 ? "" : "s"}
            </option>
          ))}
        </select>
      </label>
      <label className="mt-3 flex items-center justify-between gap-4 text-sm">
        <span>Photo frame style</span>
        <select
          className={`${select} max-w-[60%]`}
          disabled={locked || !s.presenceEnabled}
          value={s.screensaverStyle}
          onChange={(e) => void save({ screensaverStyle: e.target.value as HubSettingsWire["screensaverStyle"] })}
        >
          <option value="pile">Photo pile (dealt like cards, wiped away on waking)</option>
          <option value="photos">Family photos, full screen</option>
          <option value="scenery">HD scenery (free photos from the internet)</option>
        </select>
      </label>
      {s.screensaverStyle !== "pile" ? (
        <label className="mt-3 flex items-center justify-between gap-4 text-sm">
          <span>Movement</span>
          <select
            className={select}
            disabled={locked || !s.presenceEnabled}
            value={s.screensaverEffect}
            onChange={(e) => void save({ screensaverEffect: e.target.value as HubSettingsWire["screensaverEffect"] })}
          >
            <option value="pan">Slow zoom and drift</option>
            <option value="fade">Still, with a fade</option>
          </select>
        </label>
      ) : null}
      <p className="mt-2 text-xs text-[var(--muted)]">
        The photos change as often as &ldquo;Each photo stays up&rdquo; (the pile deals at most every 12 seconds). With no family photos, the
        scenery is used. Night mode still takes over at night. On a TV box, run its setup line again after turning this on so the browser may
        use the camera.
      </p>
    </section>
  );
}
