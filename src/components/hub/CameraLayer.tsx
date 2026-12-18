"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { applyDoorAnswer, makeDoorOffer, openDoorConnection, pairStats, sdpCandidates, sdpShape } from "@/lib/hub/door-rtc";

export interface HubCamera {
  name: string;
  embedUrl: string;
}

/** A security camera on the home network, shown as a picture that refreshes every 2 seconds. */
export interface HubSecurityCam {
  name: string;
}

export interface HubDoorbell {
  label: string;
  alwaysOn: boolean;
  /** False when the doorbell's live video can't be shown in a browser: alerts come without a view. */
  live: boolean;
  alerts: string[];
}

type DoorAlert = { type: string; at: number };

const EVENTS_MS = 3_000;
const ALERT_MS = 30_000;
/** An event older than this when the screen first hears of it (say, after a power cut) is old news. */
const STALE_MS = 90_000;

const ALERT_TEXT: Record<string, string> = {
  ring: "Someone rang the doorbell",
  person: "Someone's at the door",
  motion: "Movement at the door",
};

const WIDTH = { small: 26, medium: 34, large: 44 } as const;
/** How wide the corner window is, in vmin. */
export const tileWidthVmin = (size: TileSize): number => WIDTH[size] ?? WIDTH.medium;
export type TileSize = keyof typeof WIDTH;
/** A window's width in the bottom row, given how many windows share it. Three windows and the QR must fit across a tall screen. */
export const rowTileWidth = (size: TileSize, windows: number): string =>
  `min(${WIDTH[size] ?? WIDTH.medium}vmin, ${windows >= 3 ? 26 : windows === 2 ? 36 : 60}vw)`;

const SNAPSHOT_MS = 2_000;

/**
 * The security camera: a fresh still picture every 2 seconds, from SlipNote's server (which signs in to
 * the camera). The next picture loads before it replaces the last, so the window never flashes; if the
 * camera stops answering, the last picture stays up with a note.
 */
export function SnapshotView({ q, className }: { q: string; className?: string }) {
  const [src, setSrc] = useState<string | null>(null);
  const [failing, setFailing] = useState(false);
  useEffect(() => {
    let stop = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let last: string | null = null;
    let fails = 0;
    const sep = q ? "&" : "?";
    async function tick() {
      const started = Date.now();
      try {
        const res = await fetch(`/api/hub/security-cam${q}${sep}t=${started}`, { cache: "no-store", credentials: "include" });
        if (!res.ok) throw new Error(String(res.status));
        const blob = await res.blob();
        if (stop) return;
        const url = URL.createObjectURL(blob);
        // Swap once the new picture is decoded, then let the old one go.
        const img = new Image();
        img.src = url;
        // A picture the browser can't draw is a failure: keep the last good one up.
        const decoded = await img.decode().then(
          () => true,
          () => false,
        );
        if (stop || !decoded) {
          URL.revokeObjectURL(url);
          if (stop) return;
          throw new Error("undecodable picture");
        }
        setSrc(url);
        if (last) URL.revokeObjectURL(last);
        last = url;
        fails = 0;
        setFailing(false);
      } catch {
        fails += 1;
        if (fails >= 3) setFailing(true);
      }
      if (stop) return;
      // Every 2 seconds from the start of the last ask; slower while the camera is away.
      const wait = fails >= 3 ? 10_000 : Math.max(250, SNAPSHOT_MS - (Date.now() - started));
      timer = setTimeout(() => void tick(), wait);
    }
    void tick();
    return () => {
      stop = true;
      if (timer) clearTimeout(timer);
      if (last) URL.revokeObjectURL(last);
    };
  }, [q]);
  return (
    <div className={`relative bg-stone-900 ${className ?? ""}`}>
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="" className="absolute inset-0 h-full w-full object-cover" />
      ) : (
        <div className="absolute inset-0 flex items-center justify-center text-[1.6vmin] text-stone-400">{failing ? "Camera not answering" : "Connecting…"}</div>
      )}
      {src && failing ? (
        <span className="absolute right-[1vmin] top-[1vmin] rounded-full bg-black/60 px-[1vmin] py-[0.3vmin] text-[1.2vmin] text-amber-300">
          Reconnecting…
        </span>
      ) : null}
    </div>
  );
}

async function post(q: string, body: object): Promise<{ ok: boolean; data: Record<string, string> }> {
  const res = await fetch(`/api/hub/doorbell/stream${q}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    cache: "no-store",
    credentials: "include",
    keepalive: (body as { action?: string }).action === "stop",
  });
  return { ok: res.ok, data: await res.json().catch(() => ({})) };
}

/**
 * The doorbell's live video. SlipNote's server gets Google's answer to this screen's WebRTC offer;
 * the video then comes straight from Google. A wired doorbell's view lasts 5 minutes, so it is
 * extended a minute before it runs out, and started again if anything drops.
 */
export function DoorView({ q, className }: { q: string; className?: string }) {
  const video = useRef<HTMLVideoElement>(null);
  const [status, setStatus] = useState<string | null>("Connecting to the doorbell…");

  useEffect(() => {
    let stopped = false;
    let pc: RTCPeerConnection | null = null;
    let session: string | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let failures = 0;
    // What the last try sent and got, so a failure can be reported for the doorbell check.
    let offered = "";
    let answer = "";
    let added: string[] = [];
    let reports = 0;
    const report = async (conn: RTCPeerConnection | null, why: string) => {
      // A few per page load is plenty for the doorbell check; a long outage shouldn't flood the server.
      if (++reports > 5) return;
      try {
        const st = conn ? await pairStats(conn) : { remote: [], pairs: [] };
        const text = [
          `What happened: ${why}`,
          `Browser: ${navigator.userAgent}`,
          `Ours: ${sdpCandidates(offered).join("; ") || "none"}`,
          `Google's answer: ${sdpShape(answer)}`,
          `Google's addresses: ${added.join("; ") || "none"}`,
          `Seen by the browser: ${st.remote.join("; ") || "none"}`,
          `Pairs: ${st.pairs.join("; ") || "none"}`,
        ].join("\n");
        await post(q, { action: "report", text: text.slice(0, 8000) });
      } catch {
        // Only a report.
      }
    };

    const later = (fn: () => void, ms: number) => {
      clearTimeout(timer);
      if (!stopped) timer = setTimeout(fn, ms);
    };
    const close = () => {
      if (session) void post(q, { action: "stop", mediaSessionId: session }).catch(() => undefined);
      session = null;
      pc?.close();
      pc = null;
    };
    const retry = (message: string) => {
      close();
      failures += 1;
      setStatus(message);
      // 5s, 15s, 30s, 1 min, then every 2 minutes, so a broken doorbell doesn't hammer Google but a
      // passing glitch is over quickly.
      later(() => void start(), failures === 1 ? 5_000 : Math.min(15_000 * 2 ** (failures - 2), 2 * 60_000));
    };
    // Watch the picture itself: if no new frames arrive for 20 seconds while "connected" (Google
    // ended the view, or the network hiccuped without the browser noticing), start over.
    let watch: ReturnType<typeof setInterval> | undefined;
    const watchFrames = (conn: RTCPeerConnection) => {
      clearInterval(watch);
      let last = -1;
      let still = 0;
      watch = setInterval(async () => {
        if (stopped || pc !== conn) return clearInterval(watch);
        // A hidden page may stop decoding video on purpose; only judge the picture while it's shown.
        if (document.hidden) {
          still = 0;
          return;
        }
        const st = await pairStats(conn).catch(() => null);
        if (!st || stopped || pc !== conn) return;
        still = st.frames > last ? 0 : still + 1;
        last = st.frames;
        if (still >= 4) {
          clearInterval(watch);
          void report(conn, "the picture froze");
          retry("The door view froze. Reconnecting…");
        }
      }, 5_000);
    };
    const keepAlive = (expiresAt: string) => {
      const ms = new Date(expiresAt).getTime() - Date.now() - 60_000;
      later(async () => {
        const conn = pc;
        const was = session;
        if (!conn || !was) return;
        const r = await post(q, { action: "extend", mediaSessionId: was }).catch(() => null);
        // The view restarted (or closed) while Google answered: that restart is in charge now.
        if (stopped || pc !== conn || session !== was) return;
        if (r?.ok && r.data.expiresAt) {
          if (r.data.mediaSessionId) session = r.data.mediaSessionId;
          keepAlive(r.data.expiresAt);
        } else {
          // Battery doorbells can't be extended: start a fresh view instead.
          close();
          void start();
        }
      }, Math.max(ms, 30_000));
    };
    async function start() {
      if (stopped) return;
      let mine: RTCPeerConnection | null = null;
      try {
        const conn = openDoorConnection();
        mine = conn;
        pc = conn;
        conn.ontrack = (e) => {
          if (e.track.kind !== "video" || !video.current) return;
          video.current.srcObject = e.streams[0] ?? new MediaStream([e.track]);
          void video.current.play().catch(() => undefined);
        };
        let shaky: ReturnType<typeof setTimeout> | undefined;
        conn.onconnectionstatechange = () => {
          if (stopped || pc !== conn) return;
          clearTimeout(shaky);
          if (conn.connectionState === "connected") {
            failures = 0;
            setStatus(null);
            watchFrames(conn);
          }
          // Some browsers sit at "disconnected" for a long time instead of giving up: give it 10 seconds.
          if (conn.connectionState === "disconnected") {
            shaky = setTimeout(() => {
              if (stopped || pc !== conn || conn.connectionState !== "disconnected") return;
              void report(conn, "the connection went quiet");
              retry("The door view dropped. Trying again…");
            }, 10_000);
          }
          if (conn.connectionState === "failed") {
            // Read the browser's view of what failed before the retry closes this connection.
            void report(conn, "the connection failed").finally(() => {
              if (!stopped && pc === conn) retry("The door view dropped. Trying again…");
            });
          }
        };
        const offerSdp = await makeDoorOffer(conn);
        if (stopped || pc !== conn) return;
        const r = await post(q, { action: "start", offerSdp });
        if (stopped || pc !== conn) {
          // The view closed while Google was answering: end that session now rather than let it run 5 minutes.
          if (r.data.mediaSessionId) void post(q, { action: "stop", mediaSessionId: r.data.mediaSessionId }).catch(() => undefined);
          return;
        }
        if (!r.ok || !r.data.answerSdp) {
          void report(null, `Google didn't start the view: ${r.data.error ?? "no answer"}`);
          return retry(r.data.error ?? "The doorbell didn't answer. Trying again…");
        }
        session = r.data.mediaSessionId ?? null;
        answer = r.data.answerSdp;
        offered = offerSdp;
        added = await applyDoorAnswer(conn, r.data.answerSdp);
        // The connection may have failed (and a retry taken over) while the answer was applied.
        if (stopped || pc !== conn) return;
        if (r.data.expiresAt) keepAlive(r.data.expiresAt);
      } catch (e) {
        // Only the attempt that still owns the connection may report and retry.
        if (stopped || pc !== mine) return;
        void report(pc, `the view couldn't start: ${e instanceof Error ? e.message : String(e)}`);
        retry("The door view couldn't start. Trying again…");
      }
    }
    void start();
    // A page reload doesn't run React's cleanup: end Google's session as the page goes away.
    const onHide = () => close();
    window.addEventListener("pagehide", onHide);
    // Back on screen (the TV or laptop woke up) while the view is down: try again now, not after the wait.
    const onShow = () => {
      if (document.visibilityState === "visible" && !pc && !stopped) {
        failures = 0;
        later(() => void start(), 500);
      }
    };
    document.addEventListener("visibilitychange", onShow);
    return () => {
      window.removeEventListener("pagehide", onHide);
      document.removeEventListener("visibilitychange", onShow);
      stopped = true;
      clearTimeout(timer);
      clearInterval(watch);
      close();
    };
  }, [q]);

  return (
    <div className={`relative overflow-hidden bg-black ${className ?? ""}`}>
      <video ref={video} muted autoPlay playsInline className="h-full w-full object-cover" />
      {status ? (
        <p className="absolute inset-0 flex items-center justify-center p-[2vmin] text-center text-[1.6vmin] text-stone-400">{status}</p>
      ) : null}
    </div>
  );
}

/** Watches for doorbell events and returns the one to show, for 30 seconds. */
const RANK: Record<string, number> = { motion: 1, person: 2, ring: 3 };

function useDoorAlert(q: string, alerts: string[] | null): DoorAlert | null {
  const [alert, setAlert] = useState<DoorAlert | null>(null);
  const seen = useRef<string | null | undefined>(undefined);
  const alerted = useRef<{ id: string; type: string } | null>(null);
  const key = alerts?.join(",") ?? null;

  useEffect(() => {
    if (key === null) return;
    const wanted = key.split(",").filter(Boolean);
    let stop = false;
    let clear: ReturnType<typeof setTimeout> | undefined;
    // Checks can overlap on a slow network: only the newest answer counts.
    let asked = 0;
    let applied = 0;
    const check = async () => {
      const mine = ++asked;
      try {
        const res = await fetch(`/api/hub/doorbell${q}`, { cache: "no-store", credentials: "include" });
        const body = (await res.json().catch(() => ({}))) as { event?: { id: string; type: string; at: string } | null; now?: string };
        if (stop || !res.ok || mine < applied) return;
        applied = mine;
        const ev = body.event;
        const first = seen.current === undefined;
        // A visit can grow (motion, then a ring): it is the same id with a stronger type.
        const sig = ev ? `${ev.id}|${ev.type}` : null;
        if (!ev || sig === seen.current) {
          if (first) seen.current = sig;
          return;
        }
        seen.current = sig;
        const at = new Date(ev.at).getTime();
        const age = new Date(body.now ?? Date.now()).getTime() - at;
        if (!wanted.includes(ev.type) || age > (first ? 20_000 : STALE_MS)) return;
        // One alert per visit; it only changes when the visit becomes more important (motion, then a ring).
        if (ev.id === alerted.current?.id && RANK[ev.type] <= RANK[alerted.current.type]) return;
        alerted.current = { id: ev.id, type: ev.type };
        setAlert({ type: ev.type, at });
        clearTimeout(clear);
        clear = setTimeout(() => setAlert(null), ALERT_MS);
      } catch {
        // Next check tries again.
      }
    };
    void check();
    const t = setInterval(() => void check(), EVENTS_MS);
    return () => {
      stop = true;
      clearInterval(t);
      clearTimeout(clear);
      // The alert's timer goes with this effect, so the alert must too (or the big view would stay).
      setAlert(null);
    };
  }, [q, key]);

  return key === null ? null : alert;
}

/** The label strip over the bottom of a corner window: a red LIVE badge and the name. */
function LiveLabel({ name, big }: { name: string; big?: boolean }) {
  return (
    <div
      className={`pointer-events-none absolute inset-x-0 bottom-0 flex items-center gap-[0.9vmin] bg-gradient-to-t from-black/80 via-black/35 to-transparent ${
        big ? "px-[2vmin] pb-[1.4vmin] pt-[5vmin]" : "px-[1.2vmin] pb-[0.9vmin] pt-[3.5vmin]"
      }`}
    >
      <span
        className={`flex shrink-0 items-center gap-[0.5vmin] rounded-full bg-black/55 font-semibold tracking-wider text-white ring-1 ring-white/15 ${
          big ? "px-[1.2vmin] py-[0.4vmin] text-[1.8vmin]" : "px-[0.9vmin] py-[0.25vmin] text-[1.15vmin]"
        }`}
      >
        <span className={`rounded-full bg-red-500 ${big ? "h-[1.2vmin] w-[1.2vmin]" : "h-[0.8vmin] w-[0.8vmin]"}`} />
        LIVE
      </span>
      <span className={`truncate font-medium text-white/90 drop-shadow ${big ? "text-[2.4vmin]" : "text-[1.5vmin]"}`}>{name}</span>
    </div>
  );
}

const WINDOW = "overflow-hidden bg-black shadow-[0_1.5vmin_4vmin_rgba(0,0,0,0.55)] ring-1 ring-white/20";

const ROW_SPOTS = ["justify-start px-[2.5%]", "justify-center", "justify-end px-[2.5%]"] as const;

/**
 * The bottom row: the live cam, the front door (the "peephole") and the guest Wi-Fi QR side by side,
 * whichever this screen has turned on. The row moves between left, middle and right every few
 * minutes (burn-in care). When the doorbell goes off, the door view grows to the middle of the screen
 * for 30 seconds.
 */
export function CameraLayer({
  q,
  camera,
  securityCam = null,
  doorbell,
  size,
  spot,
  tilesHidden,
  bottom = "2.5%",
  extra,
  single = false,
}: {
  q: string;
  camera: HubCamera | null;
  /** The security camera's still picture, refreshed every 2 seconds. */
  securityCam?: HubSecurityCam | null;
  doorbell: HubDoorbell | null;
  size: TileSize;
  /** Left, middle or right (see rowSpot). */
  spot: 0 | 1 | 2;
  /** Quiet hours or a photo break: no corner window, but alerts still come through. */
  tilesHidden: boolean;
  /** How far up from the bottom the window sits (the wide layout puts it above the week strip). */
  bottom?: string;
  /** More to show in the row, such as the Wi-Fi QR. */
  extra?: ReactNode;
  /** Room for one window only (the wide panel's slot): the door wins, then the security camera, then the cam. */
  single?: boolean;
}) {
  const alert = useDoorAlert(q, doorbell ? doorbell.alerts : null);
  const doorInRow = Boolean(doorbell?.alwaysOn);
  const showDoor = Boolean(doorbell && (alert || (doorInRow && !tilesHidden)));
  // While the door is big after a ring, the cam steps aside so the door has the screen.
  const showSecurity = Boolean(securityCam && !tilesHidden && !alert && !(single && doorInRow));
  const showCam = Boolean(camera && !tilesHidden && !alert && !(single && (doorInRow || showSecurity)));
  const windows = Number(showCam) + Number(showSecurity) + Number(doorInRow);
  const width = rowTileWidth(size, windows);
  const showExtra = Boolean(extra) && !tilesHidden && !alert;

  return (
    <>
      {alert ? (
        <div data-door-alert className="pointer-events-none fixed inset-0 z-[1100] animate-pulse border-[1.4vmin] border-amber-400" />
      ) : null}
      {showCam || showSecurity || showDoor || showExtra ? (
        // No transform on the row: the door view inside it switches to position:fixed when it grows.
        <div
          data-bottom-row
          className={`pointer-events-none fixed inset-x-0 flex items-end gap-[1.6vmin] ${alert ? "z-[1100]" : "z-[1050]"} ${ROW_SPOTS[spot]}`}
          style={{ bottom }}
        >
      {showCam && camera ? (
        <div className={`relative shrink-0 rounded-[1.6vmin] ${WINDOW}`} style={{ width }}>
          <iframe
            key={camera.embedUrl}
            src={camera.embedUrl}
            title={camera.name}
            className="block aspect-video w-full"
            allow="autoplay; encrypted-media; picture-in-picture"
            referrerPolicy="strict-origin-when-cross-origin"
          />
          <LiveLabel name={camera.name} />
        </div>
      ) : null}
      {showSecurity && securityCam ? (
        <div data-security-cam className={`relative shrink-0 rounded-[1.6vmin] ${WINDOW}`} style={{ width }}>
          <SnapshotView q={q} className="aspect-video w-full" />
          <LiveLabel name={securityCam.name} />
        </div>
      ) : null}
      {showDoor && doorbell ? (
        // One element whether small or big, so the live view keeps playing when it grows.
        <div
          className={
            alert
              ? `pointer-events-auto fixed left-1/2 top-1/2 z-[1100] w-[80vmin] -translate-x-1/2 -translate-y-1/2 rounded-[2.4vmin] ${WINDOW} ring-4 ring-amber-400`
              : `shrink-0 rounded-[1.6vmin] ${WINDOW}`
          }
          style={alert ? undefined : { width }}
        >
          {alert ? (
            <p className="bg-amber-400 px-[2vmin] py-[1.2vmin] text-center text-[3.4vmin] font-semibold text-stone-950">
              {ALERT_TEXT[alert.type] ?? "Something at the door"}
            </p>
          ) : null}
          <div className="relative">
            {doorbell.live ? (
              <DoorView q={q} className="aspect-[4/3] w-full" />
            ) : (
              <div className="flex aspect-[4/3] w-full items-center justify-center bg-stone-900 text-[2vmin] text-stone-400">
                {doorbell.label}
              </div>
            )}
            {doorbell.live ? <LiveLabel name={doorbell.label} big={Boolean(alert)} /> : null}
          </div>
        </div>
      ) : null}
      {showExtra ? extra : null}
        </div>
      ) : null}
    </>
  );
}
