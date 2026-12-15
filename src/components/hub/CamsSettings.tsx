"use client";

import Link from "next/link";
import { FoldCard } from "@/components/hub/FoldCard";
import { useEffect, useState } from "react";
import { clientApi, type HubCamWire, type HubNestWire, type HubSettingsWire } from "@/lib/client-api";

const input = "w-full rounded-lg border border-[var(--line)] bg-[var(--background)] px-3 py-2 text-sm";
const select = "rounded-lg border border-[var(--line)] bg-[var(--background)] px-2 py-1 text-sm";
const button = "rounded-lg bg-amber-500 px-3 py-1.5 text-sm font-medium text-stone-950 disabled:opacity-50";

const ALERTS = [
  ["ring", "Someone rings the doorbell"],
  ["person", "A person is seen"],
  ["motion", "Any movement (cars, animals, trees…)"],
] as const;

type Save = (patch: Partial<HubSettingsWire>, okText?: string) => Promise<boolean>;

function Check({ label, checked, disabled, onChange }: { label: string; checked: boolean; disabled?: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="mt-2 flex items-center gap-3 text-sm">
      <input type="checkbox" className="h-5 w-5 accent-amber-500" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span>{label}</span>
    </label>
  );
}

/** TV hub settings: the live cam tile and the Nest doorbell. */
export function CamsSettings({ s, locked, save }: { s: HubSettingsWire; locked: boolean; save: Save }) {
  const [cams, setCams] = useState<HubCamWire[]>([]);
  const [nest, setNest] = useState<HubNestWire | null>(null);
  const [link, setLink] = useState(s.cameraUrl);
  const [test, setTest] = useState<{ embedUrl?: string; error?: string; busy?: boolean } | null>(null);

  useEffect(() => {
    const t = setTimeout(() => {
      clientApi.hubCams().then((r) => setCams(r.cams), () => setCams([]));
      clientApi.hubNest().then((r) => setNest(r.nest), () => setNest(null));
    }, 0);
    return () => clearTimeout(t);
  }, []);

  const groups = [...new Set(cams.map((c) => c.group))];
  const alerts = s.doorbellAlerts.split(",").filter(Boolean);

  async function runTest(cameraId: string, cameraUrl: string) {
    setTest({ busy: true });
    try {
      const r = await clientApi.testHubCam(cameraId, cameraUrl);
      setTest({ embedUrl: r.embedUrl });
    } catch (e) {
      setTest({ error: e instanceof Error ? e.message : "That cam didn't load" });
    }
  }

  return (
    <FoldCard title="Live cam and front door">
      <p className="mt-1 text-xs text-[var(--muted)]">
        A bird feeder, wildlife or zoo cam along the bottom of the TV. It plays in YouTube&rsquo;s own player, with the sound off. Streams sometimes go
        off the air; use <b>Test</b> to check one.
      </p>
      <label className="mt-3 flex items-center justify-between gap-4 text-sm">
        <span>Cam</span>
        <select
          className={`${select} max-w-[65%]`}
          disabled={locked}
          value={s.cameraId}
          onChange={(e) => {
            const cameraId = e.target.value;
            setTest(null);
            if (cameraId === "custom" && !s.cameraUrl) {
              // Wait for a link before turning it on.
              void save({ cameraId: "" }).then(() => setTest({ error: "Paste a YouTube link below and press Save link." }));
              return;
            }
            void save({ cameraId });
          }}
        >
          <option value="">None</option>
          {groups.map((g) => (
            <optgroup key={g} label={g}>
              {cams
                .filter((c) => c.group === g)
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
            </optgroup>
          ))}
          <option value="custom">My own YouTube link…</option>
        </select>
      </label>
      <label className="mt-2 block text-sm">
        Or paste any YouTube live link
        <input
          className={`${input} mt-1`}
          disabled={locked}
          inputMode="url"
          placeholder="https://www.youtube.com/watch?v=…"
          value={link}
          onChange={(e) => setLink(e.target.value)}
        />
      </label>
      {!locked ? (
        <div className="mt-2 flex flex-wrap gap-2">
          <button
            type="button"
            className={button}
            disabled={!link.trim()}
            onClick={() => {
              void save({ cameraUrl: link.trim(), cameraId: "custom" }, "Cam saved. The TV updates within a minute.").then((ok) => {
                if (ok) void runTest("custom", link.trim());
              });
            }}
          >
            Save link
          </button>
          <button
            type="button"
            className="rounded-lg border border-[var(--line)] px-3 py-1.5 text-sm disabled:opacity-50"
            disabled={!s.cameraId || test?.busy}
            onClick={() => void runTest(s.cameraId, s.cameraUrl)}
          >
            {test?.busy ? "Testing…" : "Test"}
          </button>
        </div>
      ) : null}
      {test?.error ? <p className="mt-2 text-sm text-rose-300">{test.error}</p> : null}
      {test?.embedUrl ? (
        <div className="mt-3 overflow-hidden rounded-xl bg-black">
          <iframe
            src={test.embedUrl}
            title="Cam test"
            className="block aspect-video w-full"
            allow="autoplay; encrypted-media; picture-in-picture"
            referrerPolicy="strict-origin-when-cross-origin"
          />
          <p className="px-3 py-1.5 text-xs text-emerald-300">Working. This is what the TV shows.</p>
        </div>
      ) : null}
      <label className="mt-3 flex items-center justify-between gap-4 text-sm">
        <span>Size of the cam and door windows</span>
        <select
          className={select}
          disabled={locked}
          value={s.cameraSize}
          onChange={(e) => void save({ cameraSize: e.target.value as HubSettingsWire["cameraSize"] })}
        >
          <option value="small">Small</option>
          <option value="medium">Medium</option>
          <option value="large">Large</option>
        </select>
      </label>
      <p className="mt-2 text-xs text-[var(--muted)]">
        The cam, the front door and the guest Wi-Fi QR sit side by side along the bottom, whichever are turned on, and the row moves between
        left, middle and right every 5 minutes so it can&rsquo;t burn in. Each screen can pick its own under Screens. On a Raspberry Pi 2 or 3,
        keep it small.
      </p>

      <h2 className="mt-6 font-medium">Front door (Nest doorbell)</h2>
      {!nest ? (
        <p className="mt-1 text-sm text-[var(--muted)]">Loading…</p>
      ) : !nest.hasDoorbell ? (
        <>
          <p className="mt-1 text-xs text-[var(--muted)]">
            See who&rsquo;s at the door on the TV, like a peephole, and make the screen flash when someone rings or walks up. It takes a one-time
            setup with Google (Google charges a one-time $5).
          </p>
          <Link href="/tv-hub/doorbell" className={`${button} mt-3 inline-block`}>
            Set up the doorbell
          </Link>
        </>
      ) : (
        <>
          <p className="mt-1 text-sm">
            Connected: <b>{nest.deviceLabel}</b>.{" "}
            <Link href="/tv-hub/doorbell" className="text-amber-400">
              Doorbell setup
            </Link>
          </p>
          {nest.lastError ? <p className="mt-1 text-sm text-rose-300">{nest.lastError}</p> : null}
          {!nest.liveVideo ? (
            <p className="mt-1 text-sm text-amber-300">This camera&rsquo;s live video can&rsquo;t be shown on a TV browser. The screen still flashes when something happens.</p>
          ) : null}
          <Check label="Show the doorbell on the TV" checked={s.doorbellEnabled} disabled={locked} onChange={(v) => void save({ doorbellEnabled: v })} />
          {nest.liveVideo ? (
            <label className="mt-3 flex items-center justify-between gap-4 text-sm">
              <span>Front door view</span>
              <select
                className={select}
                disabled={locked || !s.doorbellEnabled}
                value={s.doorbellAlwaysOn ? "door" : "cam"}
                onChange={(e) => void save({ doorbellAlwaysOn: e.target.value === "door" })}
              >
                <option value="door">Always on, next to the cam (peephole)</option>
                <option value="cam">Only pops up when someone&rsquo;s there</option>
              </select>
            </label>
          ) : null}
          <p className="mt-3 text-sm">Flash the screen and show the door big when:</p>
          {ALERTS.map(([key, label]) => (
            <Check
              key={key}
              label={label}
              checked={alerts.includes(key)}
              disabled={locked || !s.doorbellEnabled || !nest.eventsReady}
              onChange={(v) => {
                const next = ALERTS.map(([k]) => k).filter((k) => (k === key ? v : alerts.includes(k)));
                void save({ doorbellAlerts: next.join(",") });
              }}
            />
          ))}
          {!nest.eventsReady ? (
            <p className="mt-2 text-xs text-amber-300">Alerts need the last step of the doorbell setup (events).</p>
          ) : null}
        </>
      )}
    </FoldCard>
  );
}
