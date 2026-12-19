"use client";

import type React from "react";
import { useEffect, useMemo, useRef, useState } from "react";
import { nightClockPosition, pixelChangeFor } from "@/lib/hub/screen-care";
import { Slideshow } from "./Slideshow";

export type ScreensaverStyle = "pile" | "photos" | "scenery";
export type ScreensaverEffect = "pan" | "fade";

const MOTION_KEY = "slipnote-hub-last-motion";
/** A picture that doesn't change at all for this long is a stuck camera (real cameras always flicker). */
const FROZEN_MS = 30_000;
/** A gap this long between two checks means the computer was asleep: open the camera fresh. */
const RESUME_GAP_MS = 60_000;
/** How long to wait for the browser to answer a camera request before saying it is stuck. */
const ASK_MS = 20_000;
/** The motion helper says it's there every 30 seconds; this long without a word, and it's gone. */
const HELPER_QUIET_MS = 3 * 60_000;
/** Share of the picture that must change, two frames running, to count as someone moving. */
const WAKE_SHARE = 0.012;
/** Fully Kiosk Browser's JavaScript interface (Fire tablets and other Android tablets). */
type Fully = { bind?: (event: string, code: string) => void };

/**
 * Watches for someone nearby. On a PC or Pi with a USB webcam, the page itself compares small,
 * low-resolution frames (64 by 48, grey) for change; on a tablet in Fully Kiosk Browser, it uses
 * Fully's own motion detection. Nothing is recorded or sent anywhere: the frames never leave the
 * browser. Returns whether a camera is working and when someone was last seen.
 */
export function usePresence(enabled: boolean): {
  available: boolean | null;
  lastMotion: number;
  /** When the motion helper last reported movement (0 = not yet): the screen shows a little sign. */
  helperMotion: number;
  /** Only with ?motion=1 in the screen's address: which camera, and how much it sees moving. */
  check: { camera: string; level: number; wakes: number } | null;
} {
  const [available, setAvailable] = useState<boolean | null>(null);
  const [check, setCheck] = useState<{ camera: string; level: number; wakes: number } | null>(null);
  // Kept across the 15-minute reloads, so a reload doesn't wake the screen up.
  // 0 until the page is running in the browser (the page is prerendered, where there's no clock).
  const [lastMotion, setLastMotion] = useState(0);
  const [helperMotion, setHelperMotion] = useState(0);
  const shown = useRef(0);

  useEffect(() => {
    const t = setTimeout(() => {
      let saved = 0;
      try {
        saved = Number(window.sessionStorage.getItem(MOTION_KEY));
      } catch {
        // Storage turned off: the idle time just starts again on a reload.
      }
      const start = Number.isFinite(saved) && saved > 0 ? saved : Date.now();
      shown.current = start;
      setLastMotion(start);
    }, 0);
    return () => clearTimeout(t);
  }, []);

  useEffect(() => {
    if (!enabled) return;
    // A new watch starts not knowing whether there is a camera (an older "yes" must not let the
    // screen sleep before this one has found it).
    const unknown = setTimeout(() => setAvailable(null), 0);
    let stopped = false;
    let opening = false;
    let stream: MediaStream | null = null;
    let timer: ReturnType<typeof setInterval> | undefined;

    const seen = (force = false) => {
      const now = Date.now();
      try {
        window.sessionStorage.setItem(MOTION_KEY, String(now));
      } catch {
        // Storage refused (full or turned off): the screen still wakes, it just won't remember on a reload.
      }
      // Redraw at most every 20 seconds while someone moves about; the idle wait is minutes.
      if (force || now - shown.current > 20_000) {
        shown.current = now;
        setLastMotion(now);
      }
    };

    const showCheck = new URLSearchParams(window.location.search).get("motion") === "1";

    // The SlipNote motion helper: a small program on the TV computer that watches the webcam itself
    // (outside the browser, so a stuck browser camera can't stop the screen waking). It talks to the
    // page with keys nobody presses on a wall screen: Right Shift twice every 30 s = "the helper's
    // camera works", Right Ctrl twice = "the helper is here but the camera is busy" (because this page
    // has it: the page lets go), Left Shift = someone moved. While the helper is heard, the page
    // leaves the camera alone; if it goes quiet for 3 minutes, the page uses the camera again.
    let helperAt = 0;
    let releaseCamera = () => {};
    let resumeCamera = () => {};
    let pageCameraOpen = () => false;
    const helperOn = () => helperAt > 0 && Date.now() - helperAt < HELPER_QUIET_MS;
    // Status signals come as a double press (two of the same key within 0.4 s), so one real press of
    // Right Shift or Right Ctrl on a keyboard is just a touch and never takes the camera.
    const pending: Partial<Record<string, ReturnType<typeof setTimeout>>> = {};
    // "Busy" handoffs are bounded: if the page has let go and the helper still says "busy" 20 s later
    // without ever reporting a working camera, something else holds it (or the helper can't use it):
    // the page takes its own camera back and ignores "busy" for 30 minutes.
    let releasedAt = 0; // when the page last let go for the helper (0 = not let go)
    let workedSince = false; // the helper reported a working camera since then
    let ignoreBusyUntil = 0;
    const helperStatus = (code: string) => {
      const works = code === "ShiftRight";
      const now = Date.now();
      if (works) {
        ignoreBusyUntil = 0;
        if (!releasedAt) {
          releasedAt = now;
          releaseCamera();
        }
        workedSince = true;
      } else {
        if (now < ignoreBusyUntil) return;
        if (!releasedAt || workedSince) {
          // A new "busy" spell: let go (again) and give the helper 20 s to open the camera.
          releasedAt = now;
          workedSince = false;
          releaseCamera();
        } else if (now - releasedAt > 20_000) {
          ignoreBusyUntil = now + 30 * 60_000;
          helperAt = 0;
          releasedAt = 0;
          if (!pageCameraOpen()) setAvailable(false);
          resumeCamera();
          if (showCheck)
            setCheck({ camera: "SlipNote motion helper can't get the camera: using the page's camera", level: 0, wakes: WAKE_SHARE * 100 });
          return;
        }
      }
      helperAt = now;
      setAvailable(works);
      if (showCheck)
        setCheck({
          camera: works ? "SlipNote motion helper: watching the camera" : "SlipNote motion helper: can't open the camera",
          level: 0,
          wakes: WAKE_SHARE * 100,
        });
    };
    const helperKey = (e: KeyboardEvent): boolean => {
      if (e.code !== "ShiftRight" && e.code !== "ControlRight" && e.code !== "ShiftLeft") return false;
      if (e.code === "ShiftLeft") {
        // Movement only counts from a helper the page already knows (a real keyboard's Shift still wakes).
        if (!helperOn()) return false;
        seen(true);
        setHelperMotion(Date.now());
        return true;
      }
      const code = e.code;
      const waiting = pending[code];
      if (waiting) {
        clearTimeout(waiting);
        delete pending[code];
        helperStatus(code);
      } else {
        // A single press is a person at a keyboard: it counts as a touch once no second press follows.
        pending[code] = setTimeout(() => {
          delete pending[code];
          if (!stopped) seen(true);
        }, 400);
      }
      return true;
    };
    const helperWatch = setInterval(() => {
      if (helperAt > 0 && !helperOn()) {
        // The helper stopped: no camera until the page's own one opens (the screen stays awake).
        helperAt = 0;
        releasedAt = 0;
        // The page's own camera may already be open again (plugged in, or a late answer): keep it counted.
        if (!pageCameraOpen()) setAvailable(false);
        resumeCamera();
      }
    }, 30_000);

    // A touch, click or key always wakes the screen, camera or not (tablets, touch screens).
    const touched = (e: Event) => {
      if (e instanceof KeyboardEvent && helperKey(e)) return;
      seen(true);
    };
    const wakeEvents = ["pointerdown", "touchstart", "keydown", "wheel"] as const;
    wakeEvents.forEach((e) => window.addEventListener(e, touched, { passive: true }));
    const unTouch = () => {
      clearInterval(helperWatch);
      Object.values(pending).forEach((t) => clearTimeout(t));
      wakeEvents.forEach((e) => window.removeEventListener(e, touched));
    };

    const fully = (window as unknown as { fully?: Fully }).fully;
    if (fully?.bind) {
      // Fully Kiosk: its motion detection calls back into the page.
      // Counted as working only once Fully reports motion: if its motion detection is off, the
      // screen just stays awake instead of falling asleep for good.
      (window as unknown as { __slipnoteMotion?: () => void }).__slipnoteMotion = () => {
        if (stopped) return;
        setAvailable(true);
        seen();
      };
      fully.bind("onMotion", "window.__slipnoteMotion && window.__slipnoteMotion();");
      return () => {
        stopped = true;
        clearTimeout(unknown);
        unTouch();
        (window as unknown as { __slipnoteMotion?: () => void }).__slipnoteMotion = undefined;
      };
    }

    if (!navigator.mediaDevices?.getUserMedia) {
      // Camera use needs a secure page (https, or localhost) and a browser that allows it.
      const t = setTimeout(() => {
        setAvailable(false);
        if (showCheck) setCheck({ camera: "No camera access here (the page must be https or localhost)", level: 0, wakes: WAKE_SHARE * 100 });
      }, 0);
      return () => {
        clearTimeout(t);
        clearTimeout(unknown);
        unTouch();
      };
    }
    const video = document.createElement("video");
    video.muted = true;
    video.playsInline = true;
    // Kept in the page (invisible): some browsers, Edge and Chrome on Windows among them, stop
    // updating a video that isn't in the page, so the frames never change and no one is "seen".
    video.setAttribute("aria-hidden", "true");
    Object.assign(video.style, { position: "fixed", left: "0", top: "0", width: "2px", height: "2px", opacity: "0", pointerEvents: "none" });
    document.body.appendChild(video);
    const canvas = document.createElement("canvas");
    const W = 64;
    const H = 48;
    canvas.width = W;
    canvas.height = H;
    const g = canvas.getContext("2d", { willReadFrequently: true });
    let prev: Float32Array | null = null;
    let prevMean = 0;
    let streak = 0;

    // A camera that stops sending pictures (USB hiccup, power saving, the browser pausing the hidden
    // video) must never leave the screen asleep: after a few seconds without a new picture the
    // screen counts as having no camera (so it stays awake) and the camera is opened again.
    const STALL_MS = 8_000;
    let lastFrameAt = Date.now();
    let lastTime = -1;
    let retry: ReturnType<typeof setTimeout> | undefined;
    let camera = "Camera";
    let frozenSince = 0;
    let frozenRestarts = 0;
    let lastSampleAt = Date.now();
    let unanswered: ReturnType<typeof setTimeout> | undefined;
    // The camera's own flicker from frame to frame (average per pixel), so a noisy dark picture
    // doesn't count as someone moving now that the bar drops in the dark.
    let noise = 0;

    const closeCamera = () => {
      clearInterval(timer);
      timer = undefined;
      stream?.getTracks().forEach((t) => t.stop());
      stream = null;
      video.srcObject = null;
    };
    const restart = (why: string) => {
      if (stopped || retry) return;
      closeCamera();
      setAvailable(false);
      if (showCheck) setCheck({ camera: `${camera}: ${why}, opening it again…`, level: 0, wakes: WAKE_SHARE * 100 });
      retry = setTimeout(() => {
        retry = undefined;
        open();
      }, 5_000);
    };

    const sample = () => {
      if (!g) return;
      const now = Date.now();
      // The computer slept (night mode on the NUC): many USB webcams come back stuck, so start afresh.
      const gap = now - lastSampleAt;
      lastSampleAt = now;
      // Only while the page is showing: a hidden page's timers are slowed to once a minute on purpose.
      if (gap > RESUME_GAP_MS && document.visibilityState === "visible") {
        restart("the computer woke up");
        return;
      }
      // The hidden video can be paused by the browser; start it again.
      if (video.paused) void video.play().catch(() => undefined);
      if (video.readyState >= 2 && video.currentTime !== lastTime) {
        lastTime = video.currentTime;
        lastFrameAt = now;
      } else {
        if (now - lastFrameAt > STALL_MS) restart("no new pictures");
        return;
      }
      g.drawImage(video, 0, 0, W, H);
      const d = g.getImageData(0, 0, W, H).data;
      const grey = new Float32Array(W * H);
      let sum = 0;
      for (let i = 0; i < W * H; i++) {
        grey[i] = (d[i * 4]! * 3 + d[i * 4 + 1]! * 6 + d[i * 4 + 2]!) / 10;
        sum += grey[i]!;
      }
      // Each frame is compared after taking out its overall brightness, so the room getting
      // lighter or darker (the screen's own photos changing, a lamp) isn't taken for someone moving.
      const mean = sum / (W * H);
      const bar = Math.max(pixelChangeFor(mean), Math.round(noise * 4));
      let changed = 0;
      let rawDiff = 0;
      if (prev) {
        for (let i = 0; i < W * H; i++) {
          rawDiff += Math.abs(grey[i]! - prev[i]!);
          if (Math.abs(grey[i]! - mean - (prev[i]! - prevMean)) > bar) changed++;
        }
        // Exactly the same picture again and again: the camera is stuck, even if the video says it's playing.
        if (rawDiff === 0 && mean > 4) {
          frozenSince ||= now;
          if (now - frozenSince > FROZEN_MS) {
            frozenSince = 0;
            frozenRestarts += 1;
            if (frozenRestarts > 3) {
              // Still stuck after opening it again: stay awake (no camera) and try again in 10 minutes,
              // rather than flicking between the screensaver and the calendar.
              frozenRestarts = 0;
              closeCamera();
              setAvailable(false);
              if (showCheck) setCheck({ camera: `${camera}: the picture stays stuck, trying again in 10 minutes`, level: 0, wakes: WAKE_SHARE * 100 });
              retry = setTimeout(() => {
                retry = undefined;
                open();
              }, 10 * 60_000);
              return;
            }
            restart("the picture is stuck");
            return;
          }
        } else {
          frozenSince = 0;
          frozenRestarts = 0;
        }
      }
      prev = grey;
      prevMean = mean;
      // Two changed frames in a row, so camera noise or a flicker doesn't count.
      streak = changed > W * H * WAKE_SHARE ? streak + 1 : 0;
      // Learn the flicker only from still frames (nobody moving).
      if (rawDiff > 0 && streak === 0) noise = noise ? noise * 0.95 + (rawDiff / (W * H)) * 0.05 : rawDiff / (W * H);
      if (streak >= 2) seen();
      if (showCheck) setCheck({ camera, level: Math.round((changed / (W * H)) * 1000) / 10, wakes: WAKE_SHARE * 100 });
    };

    const open = () => {
      // One camera request at a time: a second one (a camera plugged in meanwhile) would leave the
      // first camera running with nobody to stop it.
      if (opening || stopped || helperOn()) return;
      opening = true;
      // A camera request the browser never answers (a kiosk browser can hide its "Allow camera?" question,
      // so nobody can click it) would otherwise wait silently forever. Say so in the camera check, and
      // keep the screen awake meanwhile; if the answer comes later, the camera still opens then.
      clearTimeout(unanswered);
      unanswered = setTimeout(() => {
        if (!opening || stopped || helperOn()) return;
        setAvailable(false);
        if (showCheck)
          setCheck({
            camera: "Waiting for permission to use the camera. The browser never asked or got no answer: allow this address to use the camera.",
            level: 0,
            wakes: WAKE_SHARE * 100,
          });
      }, ASK_MS);
      navigator.mediaDevices
        // The front camera, where there is a choice (a Surface or other tablet also has a back one).
        .getUserMedia({ video: { facingMode: { ideal: "user" }, width: { ideal: 320 }, height: { ideal: 240 }, frameRate: { ideal: 5 } }, audio: false })
        .finally(() => {
          opening = false;
          clearTimeout(unanswered);
        })
        .then((s) => {
          if (stopped || stream || helperOn()) {
            s.getTracks().forEach((t) => t.stop());
            return;
          }
          stream = s;
          video.srcObject = s;
          void video.play().catch(() => undefined);
          const track = s.getVideoTracks()[0];
          camera = track?.label || "Camera";
          // Unplugged, or taken by another program.
          track?.addEventListener("ended", () => restart("camera stopped"));
          prev = null;
          streak = 0;
          lastTime = -1;
          lastFrameAt = Date.now();
          lastSampleAt = Date.now();
          frozenSince = 0;
          setAvailable(true);
          timer = setInterval(sample, 400);
        })
        .catch((e: unknown) => {
          if (stopped || helperOn()) return;
          setAvailable(false);
          if (showCheck) setCheck({ camera: `Camera blocked: ${e instanceof Error ? e.message : String(e)}`, level: 0, wakes: WAKE_SHARE * 100 });
          // A camera that is busy or still starting up: try again in a minute (a refusal just fails again).
          retry = setTimeout(() => {
            retry = undefined;
            open();
          }, 60_000);
        });
    };
    releaseCamera = () => {
      clearTimeout(retry);
      retry = undefined;
      closeCamera();
    };
    resumeCamera = () => {
      if (!stream && !retry) open();
    };
    pageCameraOpen = () => stream !== null;
    open();
    // A webcam plugged in (or found by the computer) after the page opened: try it straight away.
    const plugged = () => {
      if (stream || stopped || opening) return;
      clearTimeout(retry);
      retry = undefined;
      open();
    };
    navigator.mediaDevices.addEventListener?.("devicechange", plugged);

    return () => {
      stopped = true;
      clearTimeout(unknown);
      unTouch();
      navigator.mediaDevices.removeEventListener?.("devicechange", plugged);
      clearTimeout(retry);
      clearTimeout(unanswered);
      closeCamera();
      video.remove();
    };
  }, [enabled]);

  return { available: enabled ? available : null, lastMotion, helperMotion: enabled ? helperMotion : 0, check: enabled ? check : null };
}

const MOTION_EMOJI = ["👋", "😀", "🙂", "😎", "🤗", "🐾", "⭐", "🌟", "🎉", "🌈", "🦊", "🐻", "🐶", "🐱", "🦉", "🍀", "🌻", "🚀"];

/**
 * A small random emoji at the bottom of the screen for 3 seconds each time the motion helper sees
 * someone, so the family can tell the helper is working.
 */
export function MotionEmoji({ at }: { at: number }) {
  const [shown, setShown] = useState<{ at: number; emoji: string } | null>(null);
  useEffect(() => {
    // Only fresh news: a screen coming back from night mode mustn't show the last sign again.
    if (!at || Date.now() - at > 3000) return;
    const show = setTimeout(() => setShown({ at, emoji: MOTION_EMOJI[Math.floor(Math.random() * MOTION_EMOJI.length)] }), 0);
    const hide = setTimeout(() => setShown((cur) => (cur?.at === at ? null : cur)), Math.max(0, at + 3000 - Date.now()));
    return () => {
      clearTimeout(show);
      clearTimeout(hide);
    };
  }, [at]);
  if (!shown) return null;
  return (
    <div
      aria-hidden
      className="pointer-events-none fixed bottom-[1.5vmin] left-1/2 z-[3000] -translate-x-1/2 text-[4vmin] leading-none drop-shadow-[0_0.3vmin_0.6vmin_rgba(0,0,0,0.6)]"
    >
      {shown.emoji}
    </div>
  );
}

interface Card {
  key: number;
  url: string;
  left: number;
  top: number;
  rot: number;
  fx: string;
  fy: string;
}

const MAX_CARDS = 36;
const sameUrl = (u: string) => u;

/** Photos dealt onto the screen one at a time, from any side, into a growing pile. */
function Pile({ urls, seconds, leaving }: { urls: string[]; seconds: number; leaving: boolean }) {
  const [cards, setCards] = useState<Card[]>([]);
  const next = useRef(0);

  useEffect(() => {
    if (!urls.length || leaving) return;
    let cancelled = false;
    const deal = () => {
      const n = next.current++;
      const url = urls[n % urls.length]!;
      const img = new Image();
      img.onload = () => {
        if (cancelled) return;
        // Fly in from a random side, from well off screen.
        const side = Math.floor(Math.random() * 4);
        const fx = side === 0 ? "-120vw" : side === 1 ? "120vw" : `${Math.round(Math.random() * 120 - 60)}vw`;
        const fy = side === 2 ? "-120vh" : side === 3 ? "120vh" : `${Math.round(Math.random() * 120 - 60)}vh`;
        setCards((cur) =>
          [
            ...cur,
            { key: n, url, left: 12 + Math.random() * 76, top: 12 + Math.random() * 76, rot: Math.round(Math.random() * 30 - 15), fx, fy },
          ].slice(-MAX_CARDS),
        );
      };
      img.src = url;
    };
    deal();
    const t = setInterval(deal, Math.max(3, Math.min(seconds, 12)) * 1000);
    return () => {
      cancelled = true;
      clearInterval(t);
    };
  }, [urls, seconds, leaving]);

  // A photo taken out of the list leaves the pile now; the others stay where they are.
  const current = new Set(urls);
  return (
    <div className="absolute inset-0 overflow-hidden">
      {cards.filter((c) => current.has(c.url)).map((c) => (
        <div
          key={c.key}
          className="absolute"
          style={{
            left: `${c.left}%`,
            top: `${c.top}%`,
            // On waking, the left half slides away left and the right half right, like opening curtains.
            transform: leaving ? `translate(${c.left < 50 ? "-150vw" : "150vw"}, -50%)` : "translate(-50%, -50%)",
            transition: leaving ? "transform 1s cubic-bezier(0.6, 0, 0.8, 0.4)" : undefined,
          }}
        >
          <div
            className="bg-[#f6f1e7] p-[1.1vmin] pb-[3.2vmin] shadow-[0_1.2vmin_3vmin_rgba(0,0,0,0.6)]"
            style={
              {
                "--fx": c.fx,
                "--fy": c.fy,
                "--r": `${c.rot}deg`,
                transform: `rotate(${c.rot}deg)`,
                animation: "slipnote-deal 1.4s cubic-bezier(0.2, 0.8, 0.3, 1)",
              } as React.CSSProperties
            }
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={c.url} alt="" className="block max-h-[38vmin] max-w-[38vmin] object-cover" />
          </div>
        </div>
      ))}
    </div>
  );
}

/** Free HD scenery from Lorem Picsum (Unsplash photos, free to use), sized for this screen. */
export function sceneryUrls(day: string): string[] {
  const dpr = typeof window === "undefined" ? 1 : Math.min(window.devicePixelRatio || 1, 2);
  const w = typeof window === "undefined" ? 1080 : Math.min(1920, Math.round(window.innerWidth * dpr));
  const h = typeof window === "undefined" ? 1920 : Math.min(1920, Math.round(window.innerHeight * dpr));
  return Array.from({ length: 40 }, (_, i) => `https://picsum.photos/seed/slipnote-${day}-${i}/${w}/${h}`);
}

/**
 * The screensaver: shown when nobody has been near the screen for a while. On waking, the pile
 * wipes away like curtains opening; the other styles fade.
 */
export function Screensaver({
  active,
  style,
  effect,
  photoUrls,
  seconds,
  fit,
  time,
  epoch,
  day,
}: {
  active: boolean;
  style: ScreensaverStyle;
  effect: ScreensaverEffect;
  /** The family's photos; with none, the scenery is used. */
  photoUrls: string[];
  seconds: number;
  fit: "cover" | "contain";
  time: string;
  epoch: number;
  day: string;
}) {
  const [mounted, setMounted] = useState(active);
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    if (active) {
      const t = setTimeout(() => {
        setLeaving(false);
        setMounted(true);
      }, 0);
      return () => clearTimeout(t);
    }
    if (!mounted) return;
    const start = setTimeout(() => setLeaving(true), 0);
    const end = setTimeout(() => {
      setMounted(false);
      setLeaving(false);
    }, 1100);
    return () => {
      clearTimeout(start);
      clearTimeout(end);
    };
  }, [active, mounted]);

  const useScenery = style === "scenery" || !photoUrls.length;
  const photoKey = photoUrls.join("|");
  // Stable between redraws (the clock redraws every minute), so the pile and slideshow keep going.
  const urls = useMemo(() => (useScenery ? sceneryUrls(day) : photoKey.split("|")), [useScenery, day, photoKey]);
  const slides = useMemo(() => urls.map((u) => ({ id: u })), [urls]);

  if (!mounted) return null;
  // The pile wipes away on waking; everything else (scenery included, when there are no photos) fades.
  const pile = style === "pile" && !useScenery;
  const pos = nightClockPosition(epoch);
  return (
    <div
      data-hold-reload
      className="fixed inset-0 z-[1040] cursor-none overflow-hidden bg-[#0b0a09]"
      style={pile ? undefined : { opacity: leaving ? 0 : 1, transition: "opacity 1s ease-in-out" }}
    >
      {pile ? (
        <Pile urls={urls} seconds={seconds} leaving={leaving} />
      ) : (
        <Slideshow
          photos={slides}
          seconds={seconds}
          fit={useScenery ? "cover" : fit}
          photoUrl={sameUrl}
          pan={effect === "pan"}
        />
      )}
      {/* A small clock that moves each minute, so it never burns in. */}
      <p
        className="absolute z-10 rounded-full bg-black/45 px-[1.4vmin] py-[0.4vmin] text-[3.2vmin] font-light tabular-nums text-white/75"
        style={{ left: `${pos.left}%`, top: `${pos.top}%`, opacity: leaving ? 0 : 1, transition: "opacity 0.5s" }}
      >
        {time}
      </p>
    </div>
  );
}
