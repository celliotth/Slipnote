"use client";

import { useEffect, useRef, useState } from "react";

export interface HubCamera {
  name: string;
  embedUrl: string;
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
      // 15s, 30s, 1 min … up to 5 minutes between tries, so a broken doorbell doesn't hammer Google.
      later(() => void start(), Math.min(15_000 * 2 ** (failures - 1), 5 * 60_000));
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
      try {
        // Google's public STUN server, so the TV offers its outside address too. Without it, a browser
        // that hides its local address (Chrome does, unless the page uses the camera) may never connect.
        const conn = new RTCPeerConnection({ iceServers: [{ urls: "stun:stun.l.google.com:19302" }] });
        pc = conn;
        // Google wants audio, then video, then a data channel, in that order.
        conn.addTransceiver("audio", { direction: "recvonly" });
        conn.addTransceiver("video", { direction: "recvonly" });
        conn.createDataChannel("dataSendChannel");
        conn.ontrack = (e) => {
          if (e.track.kind !== "video" || !video.current) return;
          video.current.srcObject = e.streams[0] ?? new MediaStream([e.track]);
          void video.current.play().catch(() => undefined);
        };
        conn.onconnectionstatechange = () => {
          if (stopped || pc !== conn) return;
          if (conn.connectionState === "connected") {
            failures = 0;
            setStatus(null);
          }
          if (conn.connectionState === "failed") retry("The door view dropped. Trying again…");
        };
        const offer = await conn.createOffer();
        await conn.setLocalDescription(offer);
        // Google doesn't take addresses sent later ("trickle"): wait until the browser has found its
        // addresses (or 4 seconds), and send the offer with all of them in it.
        await new Promise<void>((done) => {
          if (conn.iceGatheringState === "complete") return done();
          const t = setTimeout(done, 4000);
          conn.addEventListener("icegatheringstatechange", () => {
            if (conn.iceGatheringState === "complete") {
              clearTimeout(t);
              done();
            }
          });
        });
        if (stopped || pc !== conn) return;
        const r = await post(q, { action: "start", offerSdp: conn.localDescription?.sdp ?? offer.sdp ?? "" });
        if (stopped || pc !== conn) {
          // The view closed while Google was answering: end that session now rather than let it run 5 minutes.
          if (r.data.mediaSessionId) void post(q, { action: "stop", mediaSessionId: r.data.mediaSessionId }).catch(() => undefined);
          return;
        }
        if (!r.ok || !r.data.answerSdp) return retry(r.data.error ?? "The doorbell didn't answer. Trying again…");
        session = r.data.mediaSessionId ?? null;
        await conn.setRemoteDescription({ type: "answer", sdp: r.data.answerSdp });
        if (r.data.expiresAt) keepAlive(r.data.expiresAt);
      } catch {
        retry("The door view couldn't start. Trying again…");
      }
    }
    void start();
    // A page reload doesn't run React's cleanup: end Google's session as the page goes away.
    const onHide = () => close();
    window.addEventListener("pagehide", onHide);
    return () => {
      window.removeEventListener("pagehide", onHide);
      stopped = true;
      clearTimeout(timer);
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
    const check = async () => {
      try {
        const res = await fetch(`/api/hub/doorbell${q}`, { cache: "no-store", credentials: "include" });
        const body = (await res.json().catch(() => ({}))) as { event?: { id: string; type: string; at: string } | null; now?: string };
        if (stop || !res.ok) return;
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

/**
 * The corner window: either the live cam or the front door (the "peephole"), never both. When the
 * doorbell goes off, the door view grows to the middle of the screen for 30 seconds.
 */
export function CameraLayer({
  q,
  camera,
  doorbell,
  size,
  side,
  tilesHidden,
  bottom = "2.5%",
}: {
  q: string;
  camera: HubCamera | null;
  doorbell: HubDoorbell | null;
  size: TileSize;
  side: "left" | "right";
  /** Quiet hours or a photo break: no corner window, but alerts still come through. */
  tilesHidden: boolean;
  /** How far up from the bottom the window sits (the wide layout puts it above the week strip). */
  bottom?: string;
}) {
  const alert = useDoorAlert(q, doorbell ? doorbell.alerts : null);
  const width = `${WIDTH[size] ?? WIDTH.medium}vmin`;
  // The family picks what the corner shows: the door (peephole) or the cam.
  const doorInCorner = Boolean(doorbell?.alwaysOn);
  const showDoor = Boolean(doorbell && (alert || (doorInCorner && !tilesHidden)));
  // While the door is up (in the corner or big), the cam stays off: one video at a time.
  const showCam = Boolean(camera && !tilesHidden && !alert && !doorInCorner);
  const corner = side === "left" ? "left-[2.5%]" : "right-[2.5%]";

  return (
    <>
      {alert ? (
        <div data-door-alert className="pointer-events-none fixed inset-0 z-[1100] animate-pulse border-[1.4vmin] border-amber-400" />
      ) : null}
      {showCam && camera ? (
        <div className={`pointer-events-none fixed z-[1050] rounded-[1.6vmin] ${WINDOW} ${corner}`} style={{ width, bottom }}>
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
      {showDoor && doorbell ? (
        // One element whether small or big, so the live view keeps playing when it grows.
        <div
          className={
            alert
              ? `fixed left-1/2 top-1/2 z-[1100] w-[80vmin] -translate-x-1/2 -translate-y-1/2 rounded-[2.4vmin] ${WINDOW} ring-4 ring-amber-400`
              : `pointer-events-none fixed z-[1050] rounded-[1.6vmin] ${WINDOW} ${corner}`
          }
          style={alert ? undefined : { width, bottom }}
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
    </>
  );
}
