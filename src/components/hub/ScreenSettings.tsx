"use client";

import { useState } from "react";
import { clientApi, type HubDisplayWire, type HubScreenOverrides } from "@/lib/client-api";
import { SCREEN_PRESETS } from "@/lib/hub/screen-presets";

const select = "rounded-lg border border-[var(--line)] bg-[var(--background)] px-2 py-1 text-sm max-w-[55%]";

type Key = keyof HubScreenOverrides;
const OFF = "__off";
type Choice = { label: string; value: string };

/** One row: "Same as the main settings", or this screen's own choice. */
function Row({
  label,
  k,
  choices,
  o,
  set,
  numeric,
}: {
  label: string;
  k: Key;
  choices: Choice[];
  o: HubScreenOverrides;
  set: (next: HubScreenOverrides) => void;
  numeric?: boolean;
}) {
  // A cam id of "" means no cam, which the list shows as its own choice.
  const current = k === "cameraId" && o[k] === "" ? OFF : o[k];
  return (
    <label className="flex items-center justify-between gap-3 py-1.5 text-sm">
      <span>{label}</span>
      <select
        className={select}
        value={current === undefined ? "" : String(current)}
        onChange={(e) => {
          const next = { ...o };
          const v = e.target.value;
          if (v === "") delete next[k];
          else if (v === OFF) (next as Record<string, unknown>)[k] = "";
          else (next as Record<string, unknown>)[k] = numeric ? Number(v) : v === "true" ? true : v === "false" ? false : v;
          set(next);
        }}
      >
        <option value="">Same as main settings</option>
        {choices.map((c) => (
          <option key={c.value} value={c.value}>
            {c.label}
          </option>
        ))}
      </select>
    </label>
  );
}

const showHide: Choice[] = [
  { label: "Show", value: "true" },
  { label: "Hide", value: "false" },
];
const onOff: Choice[] = [
  { label: "On", value: "true" },
  { label: "Off", value: "false" },
];

/**
 * A screen's own choices, for a second screen that should look different: an old tablet with just
 * two weeks, the time and the weather, or a hallway screen with the calendar and the doorbell.
 */
export function ScreenSettings({ display, onSaved }: { display: HubDisplayWire; onSaved: (d: HubDisplayWire) => void }) {
  const [o, setO] = useState<HubScreenOverrides>(display.overrides ?? {});
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const changed = JSON.stringify(o) !== JSON.stringify(display.overrides ?? {});

  async function save(next: HubScreenOverrides) {
    setBusy(true);
    setMsg(null);
    // The boxes as they were when Save (or a preset, or "Same as main settings") was pressed.
    const before = JSON.stringify(o);
    try {
      const r = await clientApi.updateHubDisplay(display.id, { overrides: next });
      // Take the server's tidied version, unless something was changed while it saved.
      setO((cur) => (JSON.stringify(cur) === before ? (r.display.overrides ?? {}) : cur));
      onSaved(r.display);
      setMsg({ ok: true, text: "Saved. This screen updates within a minute." });
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : "Couldn't save" });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-2 rounded-xl border border-[var(--line)] p-3">
      <p className="text-xs text-[var(--muted)]">
        Anything left on &ldquo;Same as main settings&rdquo; follows the settings on this page. The layout also fits itself to the screen&rsquo;s
        size and which way up it is.
      </p>
      <div className="mt-2 flex flex-wrap gap-2">
        {SCREEN_PRESETS.map((p) => (
          <button
            key={p.id}
            type="button"
            className="rounded-lg border border-[var(--line)] px-2.5 py-1 text-xs"
            onClick={() => setO({ ...p.overrides })}
          >
            {p.name}
          </button>
        ))}
      </div>
      <div className="mt-2 divide-y divide-[var(--line)]">
        <Row label="Calendar" k="showCalendar" choices={showHide} o={o} set={setO} />
        <Row
          label="Weeks (month grid)"
          k="calendarWeeks"
          numeric
          choices={[1, 2, 3, 4, 5, 6].map((n) => ({ label: `${n} week${n === 1 ? "" : "s"}`, value: String(n) }))}
          o={o}
          set={setO}
        />
        <Row
          label="Calendar text size"
          k="calendarTextSize"
          choices={[
            { label: "Extra small", value: "xs" },
            { label: "Small", value: "small" },
            { label: "Medium", value: "medium" },
            { label: "Large", value: "large" },
            { label: "XL", value: "xl" },
          ]}
          o={o}
          set={setO}
        />
        <Row
          label="Days (row of days)"
          k="calendarDays"
          numeric
          choices={[3, 5, 7, 10, 14].map((n) => ({ label: `${n} days`, value: String(n) }))}
          o={o}
          set={setO}
        />
        <Row label="Weather" k="showWeather" choices={showHide} o={o} set={setO} />
        <Row label="Photos" k="showPhotos" choices={showHide} o={o} set={setO} />
        <Row label="To-dos" k="showTodos" choices={showHide} o={o} set={setO} />
        <Row label="Chores" k="showChores" choices={showHide} o={o} set={setO} />
        <Row label="Shopping list" k="showShopping" choices={showHide} o={o} set={setO} />
        <Row label="Dinner" k="showDinner" choices={showHide} o={o} set={setO} />
        <Row label="Guest Wi-Fi code" k="showWifi" choices={showHide} o={o} set={setO} />
        <Row
          label="Look"
          k="style"
          choices={[
            { label: "Month grid", value: "classic" },
            { label: "Big print", value: "agenda" },
            { label: "Photo frame", value: "frame" },
          ]}
          o={o}
          set={setO}
        />
        <Row
          label="Layout"
          k="layout"
          choices={[
            { label: "Fit the screen", value: "auto" },
            { label: "Tall", value: "portrait" },
            { label: "Wide", value: "landscape" },
          ]}
          o={o}
          set={setO}
        />
        <Row
          label="Hourly photo break"
          k="photoBreakMinutes"
          numeric
          choices={[0, 1, 3, 5].map((n) => ({ label: n ? `${n} min` : "None", value: String(n) }))}
          o={o}
          set={setO}
        />
        <Row label="Live cam" k="cameraId" choices={[{ label: "None on this screen", value: OFF }]} o={o} set={setO} />
        <Row label="Security camera" k="securityCamEnabled" choices={showHide} o={o} set={setO} />
        <Row label="Doorbell" k="doorbellEnabled" choices={showHide} o={o} set={setO} />
        <Row
          label="Front door view"
          k="doorbellAlwaysOn"
          choices={[
            { label: "Always on", value: "true" },
            { label: "Only when someone's there", value: "false" },
          ]}
          o={o}
          set={setO}
        />
        <Row label="Wake on motion (camera)" k="presenceEnabled" choices={onOff} o={o} set={setO} />
        <Row
          label="Photo frame after"
          k="presenceIdleMinutes"
          numeric
          choices={[1, 5, 10, 15, 30, 60].map((n) => ({ label: `${n} min`, value: String(n) }))}
          o={o}
          set={setO}
        />
        <Row
          label="Photo frame style"
          k="screensaverStyle"
          choices={[
            { label: "Photo pile", value: "pile" },
            { label: "Family photos", value: "photos" },
            { label: "HD scenery", value: "scenery" },
          ]}
          o={o}
          set={setO}
        />
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button
          type="button"
          className="rounded-lg bg-amber-500 px-3 py-1.5 text-sm font-medium text-stone-950 disabled:opacity-50"
          disabled={busy || !changed}
          onClick={() => void save(o)}
        >
          Save this screen
        </button>
        <button
          type="button"
          className="rounded-lg border border-[var(--line)] px-3 py-1.5 text-sm disabled:opacity-50"
          disabled={busy || !Object.keys(display.overrides ?? {}).length}
          onClick={() => void save({})}
        >
          Same as main settings
        </button>
        {msg ? <span className={`text-sm ${msg.ok ? "text-emerald-300" : "text-rose-300"}`}>{msg.text}</span> : null}
      </div>
    </div>
  );
}
