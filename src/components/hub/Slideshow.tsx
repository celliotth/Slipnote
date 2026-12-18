"use client";

import type React from "react";
import { useEffect, useMemo, useRef, useState } from "react";

export function shuffle<T>(list: T[]): T[] {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

/** Two stacked layers that cross-fade: cheap enough for an older Raspberry Pi. */
export function Slideshow({
  photos,
  seconds,
  fit,
  photoUrl,
  pan = false,
}: {
  photos: { id: string }[];
  seconds: number;
  fit: "cover" | "contain";
  photoUrl: (id: string) => string;
  /** Slowly zoom and drift each photo while it's up (the screensaver's "pan" effect). */
  pan?: boolean;
}) {
  const key = photos.map((p) => p.id).join(",");
  const order = useMemo(() => shuffle(photos.map((p) => p.id)), [key]); // eslint-disable-line react-hooks/exhaustive-deps
  const [index, setIndex] = useState(0);
  const failures = useRef(0);
  const [layers, setLayers] = useState<{ a: string | null; b: string | null; showA: boolean; n: number }>({ a: null, b: null, showA: true, n: 0 });

  useEffect(() => {
    if (!order.length) return;
    const id = order[index % order.length]!;
    const url = photoUrl(id);
    const img = new Image();
    let cancelled = false;
    let settled = false;
    let advance: ReturnType<typeof setTimeout> | undefined;
    const period = Math.max(5, seconds) * 1000;
    const failed = () => {
      if (cancelled || settled) return;
      settled = true;
      img.src = "";
      // Skip a broken photo, but back off so a server that's down (or a screen that was removed)
      // doesn't get hammered with requests. After a full pass of failures, wait the normal interval.
      failures.current += 1;
      const delay = failures.current >= order.length ? period : Math.min(failures.current * 2000, 10_000);
      advance = setTimeout(() => setIndex((i) => i + 1), delay);
    };
    img.onload = () => {
      if (cancelled || settled) return;
      settled = true;
      failures.current = 0;
      setLayers((cur) => (cur.showA ? { ...cur, b: url, showA: false, n: cur.n + 1 } : { ...cur, a: url, showA: true, n: cur.n + 1 }));
      // Each photo gets its full time on screen, counted from when it is ready.
      advance = setTimeout(() => setIndex((i) => i + 1), period);
    };
    img.onerror = failed;
    // A photo that never finishes loading counts as broken, so the show moves on.
    const loadLimit = setTimeout(failed, 30_000);
    img.src = url;
    // Warm the next photo so the fade never waits on the network.
    const next = new Image();
    next.src = photoUrl(order[(index + 1) % order.length]!);
    return () => {
      cancelled = true;
      clearTimeout(loadLimit);
      if (advance) clearTimeout(advance);
    };
  }, [index, order, photoUrl, seconds]);

  if (!order.length) return null;
  // Each photo drifts a different way: four directions, taken in turn.
  const drift = [
    ["-3%", "-2%"],
    ["3%", "-2%"],
    ["-3%", "2%"],
    ["3%", "2%"],
  ] as const;
  const panStyle = (n: number): React.CSSProperties | undefined =>
    pan
      ? ({
          "--px": drift[n % 4]![0],
          "--py": drift[n % 4]![1],
          animation: `slipnote-kenburns ${Math.max(5, seconds) + 2}s ease-out forwards`,
        } as React.CSSProperties)
      : undefined;
  // A photo taken out of the list (deleted, or the folder changed) stops showing, even if the next one is slow.
  const eligible = new Set(order.map((id) => photoUrl(id)));
  const layer = (url: string | null, visible: boolean, n: number) =>
    url && eligible.has(url) ? (
      <div
        className="absolute inset-0 bg-black transition-opacity duration-[1500ms] ease-in-out"
        style={{ opacity: visible ? 1 : 0 }}
      >
        {/* A plain <img>: next/image would re-encode photos the server already sized for the TV. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          key={`${url}-${n}`}
          src={url}
          alt=""
          className={`absolute inset-0 h-full w-full ${fit === "contain" ? "object-contain" : "object-cover"}`}
          style={panStyle(n)}
        />
      </div>
    ) : null;
  return (
    <div className="absolute inset-0 overflow-hidden bg-black">
      {layer(layers.a, layers.showA, layers.showA ? layers.n : layers.n - 1)}
      {layer(layers.b, !layers.showA, layers.showA ? layers.n - 1 : layers.n)}
    </div>
  );
}

