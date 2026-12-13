"use client";

import { useEffect, useState } from "react";
import { nightClockPosition } from "@/lib/hub/screen-care";

const CHECK_MS = 4_000;
const RETRY_MS = 15_000;
const OFFLINE = "SlipNote isn't answering. Check this screen is on the home Wi-Fi.";

async function pair(body: object): Promise<{ ok: boolean; data: Record<string, string> }> {
  const res = await fetch("/api/hub/pair", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    cache: "no-store",
  });
  return { ok: res.ok, data: await res.json().catch(() => ({})) };
}

/**
 * A screen that isn't connected yet: a big code to type into SlipNote on a phone. SlipNote makes
 * this screen's secret and, once the code is typed, its link (passed to `onPaired`). The code block
 * drifts slowly so it can't burn in, however long it waits.
 */
export function PairingScreen({ onPaired }: { onPaired: (token: string) => void }) {
  const [code, setCode] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [now, setNow] = useState<number | null>(null);

  useEffect(() => {
    let stop = false;
    let secret: string | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const later = (ms: number) => {
      if (!stop) timer = setTimeout(() => void step(), ms);
    };
    const step = async () => {
      try {
        if (!secret) {
          const r = await pair({});
          if (stop) return;
          if (!r.ok || !r.data.secret) {
            setProblem(r.data.error ?? OFFLINE);
            return later(RETRY_MS);
          }
          secret = r.data.secret;
          setCode(r.data.code);
          setProblem(null);
          return later(CHECK_MS);
        }
        const r = await pair({ secret });
        if (stop) return;
        if (!r.ok) {
          setProblem(r.data.error ?? OFFLINE);
          return later(RETRY_MS);
        }
        setProblem(null);
        if (r.data.state === "paired" && r.data.token) {
          stop = true;
          onPaired(r.data.token);
          return;
        }
        if (r.data.state === "expired") {
          // The code ran out (30 minutes): get a fresh one straight away.
          secret = null;
          setCode(null);
          return later(0);
        }
        if (r.data.code) setCode(r.data.code);
        later(CHECK_MS);
      } catch {
        if (stop) return;
        setProblem(OFFLINE);
        later(RETRY_MS);
      }
    };
    later(0);
    const tick = setInterval(() => setNow(Date.now()), 30_000);
    const firstTick = setTimeout(() => setNow(Date.now()), 0);
    return () => {
      stop = true;
      clearTimeout(timer);
      clearTimeout(firstTick);
      clearInterval(tick);
    };
  }, [onPaired]);

  const pos = now ? nightClockPosition(now) : { left: 50, top: 50 };
  return (
    <div className="fixed inset-0 z-[1000] cursor-none overflow-hidden bg-black text-stone-100 select-none">
      <div
        className="absolute w-[80vmin] -translate-x-1/2 -translate-y-1/2 text-center transition-all duration-[3000ms]"
        // Keep the block well inside the screen while it drifts.
        style={{ left: `${30 + pos.left * 0.4}%`, top: `${30 + pos.top * 0.4}%` }}
      >
        <p className="text-[4vmin] font-light text-stone-300">Connect this screen to SlipNote</p>
        <p className="mt-[3vmin] text-[13vmin] font-semibold leading-none tracking-[0.12em] text-amber-400 tabular-nums">
          {code ? `${code.slice(0, 3)} ${code.slice(3)}` : "· · ·"}
        </p>
        <p className="mt-[4vmin] text-[2.8vmin] leading-snug text-stone-300">
          On your phone, open SlipNote, tap <b>More</b>, then <b>TV hub</b>, then <b>Connect a screen</b>, and type this code.
        </p>
        {problem ? <p className="mt-[3vmin] text-[2.4vmin] text-rose-300">{problem}</p> : null}
      </div>
    </div>
  );
}
