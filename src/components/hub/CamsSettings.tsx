"use client";

import Link from "next/link";
import { FoldCard } from "@/components/hub/FoldCard";
import { useEffect, useRef, useState } from "react";
import { clientApi, type HubCamWire, type HubNestWire, type HubSettingsWire } from "@/lib/client-api";

const input = "w-full rounded-lg border border-[var(--line)] bg-[var(--background)] px-3 py-2 text-sm";
const select = "rounded-lg border border-[var(--line)] bg-[var(--background)] px-2 py-1 text-sm";
const button = "rounded-lg bg-amber-500 px-3 py-1.5 text-sm font-medium text-stone-950 disabled:opacity-50";

const ALERTS = [
  ["ring", "Someone rings the doorbell"],
  ["person", "A person is seen"],
  ["motion", "Any movement (cars, animals, trees…)"],
] as const;

type Save = (patch: Parameters<typeof clientApi.patchHubSettings>[0], okText?: string) => Promise<boolean>;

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
  const [nestFailed, setNestFailed] = useState(false);
  const [link, setLink] = useState(s.cameraUrl);
  const [test, setTest] = useState<{ embedUrl?: string; error?: string; busy?: boolean } | null>(null);
  const [savingAlerts, setSavingAlerts] = useState(false);
  // Each test (and each change of cam) gets a number; a late answer for an older one is dropped.
  const testRun = useRef(0);

  const loadNest = () => {
    setNestFailed(false);
    clientApi.hubNest().then(
      (r) => setNest(r.nest),
      () => setNestFailed(true),
    );
  };
  useEffect(() => {
    const t = setTimeout(() => {
      clientApi.hubCams().then((r) => setCams(r.cams), () => setCams([]));
      loadNest();
    }, 0);
    return () => clearTimeout(t);
  }, []);

  const groups = [...new Set(cams.map((c) => c.group))];
  const alerts = s.doorbellAlerts.split(",").filter(Boolean);

  function clearTest(next: typeof test = null) {
    testRun.current += 1;
    setTest(next);
  }

  async function runTest(cameraId: string, cameraUrl: string) {
    const run = ++testRun.current;
    setTest({ busy: true });
    try {
      const r = await clientApi.testHubCam(cameraId, cameraUrl);
      if (run === testRun.current) setTest({ embedUrl: r.embedUrl });
    } catch (e) {
      if (run === testRun.current) setTest({ error: e instanceof Error ? e.message : "That cam didn't load" });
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
            clearTest();
            if (cameraId === "custom" && !s.cameraUrl) {
              // Wait for a link before turning it on.
              void save({ cameraId: "" }).then(() => clearTest({ error: "Paste a YouTube link below and press Save link." }));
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
        The cam, the security camera, the front door and the guest Wi-Fi QR sit side by side along the bottom, whichever are turned on, and the row moves between
        left, middle and right every 5 minutes so it can&rsquo;t burn in. Each screen can pick its own under Screens. On a Raspberry Pi 2 or 3,
        keep it small.
      </p>

      <SecurityCamSettings s={s} locked={locked} save={save} />

      <h2 className="mt-6 font-medium">Front door (Nest doorbell)</h2>
      {!nest && nestFailed ? (
        <p className="mt-1 text-sm text-rose-400">
          Couldn&rsquo;t load the doorbell setup.{" "}
          <button type="button" className="underline" onClick={loadNest}>
            Try again
          </button>
        </p>
      ) : !nest ? (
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
              disabled={locked || !s.doorbellEnabled || !nest.eventsReady || savingAlerts}
              onChange={(v) => {
                // One change at a time, so a second tick can't be built on the list from before the first saved.
                const next = ALERTS.map(([k]) => k).filter((k) => (k === key ? v : alerts.includes(k)));
                setSavingAlerts(true);
                void save({ doorbellAlerts: next.join(",") }).finally(() => setSavingAlerts(false));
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

/** The security camera: any camera on the home network with a snapshot (still picture) address. */
function SecurityCamSettings({ s, locked, save }: { s: HubSettingsWire; locked: boolean; save: Save }) {
  const [name, setName] = useState(s.securityCamName);
  const [url, setUrl] = useState(s.securityCamUrl);
  const [user, setUser] = useState(s.securityCamUser);
  const [password, setPassword] = useState("");
  const [test, setTest] = useState<{ busy?: boolean; error?: string; img?: string } | null>(null);
  // After a save the server may have tidied the address (an rtsp link, a login inside it): show what it kept.
  const [savedPair, setSavedPair] = useState(`${s.securityCamUrl}\n${s.securityCamUser}`);
  if (savedPair !== `${s.securityCamUrl}\n${s.securityCamUser}`) {
    setSavedPair(`${s.securityCamUrl}\n${s.securityCamUser}`);
    setUrl(s.securityCamUrl);
    setUser(s.securityCamUser);
  }

  useEffect(() => () => {
    if (test?.img) URL.revokeObjectURL(test.img);
  }, [test]);

  // Each test takes a number; a slower, older test's answer is dropped (and its picture freed).
  const camRun = useRef(0);
  async function runTest() {
    const mine = ++camRun.current;
    const current = () => mine === camRun.current;
    setTest({ busy: true });
    try {
      const res = await fetch(`/api/hub/security-cam?t=${Date.now()}`, { cache: "no-store", credentials: "include" });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        if (current()) setTest({ error: body.error ?? "The camera didn't send a picture." });
        return;
      }
      const img = URL.createObjectURL(await res.blob());
      // Only call it working once the browser can really draw the picture.
      const probe = new Image();
      probe.src = img;
      const drawn = await probe.decode().then(
        () => true,
        () => false,
      );
      if (!drawn || !current()) {
        URL.revokeObjectURL(img);
        if (current()) setTest({ error: "The camera sent something that isn't a picture the browser can show." });
        return;
      }
      setTest({ img });
    } catch {
      if (current()) setTest({ error: "Couldn't reach SlipNote." });
    }
  }

  // Test always checks the saved camera, so it waits until the boxes are saved.
  const unsaved = url.trim() !== s.securityCamUrl || user.trim() !== s.securityCamUser || password !== "";

  async function saveCam() {
    const patch: Parameters<Save>[0] = {
      securityCamName: name.trim() || "Security camera",
      securityCamUrl: url.trim(),
      securityCamUser: user.trim(),
    };
    if (password) patch.securityCamPassword = password;
    const ok = await save(patch, "Camera saved.");
    if (ok) {
      setPassword("");
      if (url.trim()) void runTest();
      else {
        camRun.current++;
        setTest(null);
      }
    }
  }

  return (
    <>
      <h2 className="mt-6 font-medium">Security camera</h2>
      <p className="mt-1 text-xs text-[var(--muted)]">
        Show one of your own cameras along the bottom of the TV, as a picture that refreshes every 2 seconds. Works with most cameras that have a
        snapshot (still picture) address. SlipNote&rsquo;s server signs in to the camera, so its password never reaches the TV.
      </p>
      <Check
        label="Show the security camera on the TV"
        checked={s.securityCamEnabled}
        disabled={locked || !s.securityCamUrl}
        onChange={(v) => void save({ securityCamEnabled: v })}
      />
      <label className="mt-3 block text-sm">
        Name on the TV
        <input className={`${input} mt-1`} disabled={locked} maxLength={40} placeholder="Driveway" value={name} onChange={(e) => setName(e.target.value)} />
      </label>
      <label className="mt-2 block text-sm">
        Camera address
        <input
          className={`${input} mt-1`}
          disabled={locked}
          inputMode="url"
          autoComplete="off"
          placeholder="http://192.168.1.64/ISAPI/Streaming/channels/101/picture"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
        />
      </label>
      <p className="mt-1 text-xs text-[var(--muted)]">
        The camera&rsquo;s snapshot address. For Hikvision cameras (and brands built on them) you can paste the same rtsp:// link you use in VLC, or
        just the camera&rsquo;s IP address. Other brands: Dahua/Amcrest use <code>/cgi-bin/snapshot.cgi</code>, Reolink{" "}
        <code>/cgi-bin/api.cgi?cmd=Snap&amp;channel=0</code>. A username and password inside the link are moved to the boxes below.
      </p>
      <div className="mt-2 grid grid-cols-2 gap-2">
        <label className="block text-sm">
          Username
          <input className={`${input} mt-1`} disabled={locked} autoComplete="off" value={user} onChange={(e) => setUser(e.target.value)} />
        </label>
        <label className="block text-sm">
          Password
          <input
            className={`${input} mt-1`}
            disabled={locked}
            type="password"
            autoComplete="new-password"
            placeholder={s.securityCamPasswordSet ? "Saved (type to change)" : ""}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>
      </div>
      {!locked ? (
        <div className="mt-2 flex flex-wrap gap-2">
          <button type="button" className={button} onClick={() => void saveCam()}>
            Save camera
          </button>
          <button
            type="button"
            className="rounded-lg border border-[var(--line)] px-3 py-1.5 text-sm disabled:opacity-50"
            disabled={!s.securityCamUrl || test?.busy || unsaved}
            title={unsaved ? "Save the camera first" : undefined}
            onClick={() => void runTest()}
          >
            {test?.busy ? "Testing…" : "Test saved camera"}
          </button>
          {s.securityCamPasswordSet ? (
            <button
              type="button"
              className="rounded-lg border border-[var(--line)] px-3 py-1.5 text-sm"
              onClick={() => void save({ securityCamPassword: "" }, "Camera password removed.")}
            >
              Remove password
            </button>
          ) : null}
        </div>
      ) : null}
      {test?.error ? <p className="mt-2 text-sm text-rose-300">{test.error}</p> : null}
      {test?.img ? (
        <div className="mt-3 overflow-hidden rounded-xl bg-black">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={test.img} alt="Security camera test" className="block aspect-video w-full object-cover" />
          <p className="px-3 py-1.5 text-xs text-emerald-300">Working. The TV shows a fresh picture like this every 2 seconds.</p>
        </div>
      ) : null}
    </>
  );
}
