"use client";

import { useEffect, useRef, useState } from "react";
import { HUB_PALETTE } from "@/lib/hub/screen-care";

/** Hex <-> HSV, enough for a colour field. h 0-360, s and v 0-1. */
function hexToHsv(hex: string): { h: number; s: number; v: number } {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  const n = m ? parseInt(m[1]!, 16) : 0xf59e0b;
  const r = ((n >> 16) & 255) / 255;
  const g = ((n >> 8) & 255) / 255;
  const b = (n & 255) / 255;
  const max = Math.max(r, g, b);
  const d = max - Math.min(r, g, b);
  let h = 0;
  if (d) {
    if (max === r) h = ((g - b) / d) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  return { h, s: max ? d / max : 0, v: max };
}

export function hsvToHex(h: number, s: number, v: number): string {
  const f = (k: number) => {
    const x = (k + h / 60) % 6;
    return v - v * s * Math.max(0, Math.min(x, 4 - x, 1));
  };
  return (
    "#" +
    [f(5), f(3), f(1)]
      .map((c) =>
        Math.round(c * 255)
          .toString(16)
          .padStart(2, "0"),
      )
      .join("")
  );
}

const clamp = (n: number) => Math.min(1, Math.max(0, n));

/** Drag inside an element; reports the pointer position as 0-1 fractions. */
function useDrag(onMove: (x: number, y: number) => void) {
  const ref = useRef<HTMLDivElement>(null);
  const handler = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = ref.current;
    if (!el) return;
    if (e.type === "pointerdown") el.setPointerCapture(e.pointerId);
    else if (!el.hasPointerCapture(e.pointerId)) return;
    const r = el.getBoundingClientRect();
    onMove(clamp((e.clientX - r.left) / r.width), clamp((e.clientY - r.top) / r.height));
  };
  return { ref, onPointerDown: handler, onPointerMove: handler };
}

/**
 * A colour swatch that opens a picker: a colour field to drag across, a rainbow bar for the hue,
 * quick colours, and a hex box. Calls onChange once, when Done is pressed.
 */
export function ColorPicker({
  value,
  fallback,
  label,
  onChange,
}: {
  /** The saved colour ("#rrggbb"), or "" when none is set yet. */
  value: string;
  /** What the TV uses while no colour is set. */
  fallback: string;
  label: string;
  onChange: (hex: string) => void;
}) {
  const shown = /^#[0-9a-fA-F]{6}$/.test(value) ? value : fallback;
  const [open, setOpen] = useState(false);
  const [hsv, setHsv] = useState(() => hexToHsv(shown));
  const [hexText, setHexText] = useState(shown);
  const [typing, setTyping] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const current = hsvToHex(hsv.h, hsv.s, hsv.v);

  const field = useDrag((x, y) => {
    setHsv((c) => ({ ...c, s: x, v: 1 - y }));
  });
  const hue = useDrag((x) => {
    setHsv((c) => ({ ...c, h: Math.min(359.9, x * 360) }));
  });

  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [open]);

  const pick = (hex: string) => {
    setHsv(hexToHsv(hex));
    setHexText(hex);
  };

  return (
    <span ref={box} className="relative inline-block align-middle">
      <button
        type="button"
        aria-label={`Colour for ${label}`}
        title="Colour on the TV"
        className="block h-6 w-6 rounded-full border-2 border-white/30 shadow"
        style={{ background: shown }}
        onClick={() => {
          if (!open) pick(shown);
          setOpen((o) => !o);
        }}
      />
      {open ? (
        <div className="absolute left-0 top-8 z-50 w-64 rounded-2xl border border-stone-700 bg-stone-900 p-3 text-stone-100 shadow-2xl">
          <div
            {...field}
            role="slider"
            aria-label="Shade"
            aria-valuenow={Math.round(hsv.s * 100)}
            className="relative h-36 w-full cursor-crosshair touch-none rounded-xl"
            style={{
              background: `linear-gradient(to top, #000, transparent), linear-gradient(to right, #fff, hsl(${hsv.h} 100% 50%))`,
            }}
          >
            <span
              className="pointer-events-none absolute h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow"
              style={{ left: `${hsv.s * 100}%`, top: `${(1 - hsv.v) * 100}%`, background: current }}
            />
          </div>
          <div
            {...hue}
            role="slider"
            aria-label="Colour"
            aria-valuenow={Math.round(hsv.h)}
            className="relative mt-3 h-4 w-full cursor-pointer touch-none rounded-full"
            style={{ background: "linear-gradient(to right, #f00, #ff0, #0f0, #0ff, #00f, #f0f, #f00)" }}
          >
            <span
              className="pointer-events-none absolute top-1/2 h-5 w-5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow"
              style={{ left: `${(hsv.h / 360) * 100}%`, background: `hsl(${hsv.h} 100% 50%)` }}
            />
          </div>
          <div className="mt-3 flex flex-wrap gap-1.5">
            {HUB_PALETTE.map((c) => (
              <button
                key={c}
                type="button"
                aria-label={c}
                className="h-6 w-6 rounded-full border border-white/20"
                style={{ background: c }}
                onClick={() => pick(c)}
              />
            ))}
          </div>
          <div className="mt-3 flex items-center gap-2">
            <span className="h-8 w-8 shrink-0 rounded-lg border border-white/20" style={{ background: current }} />
            <input
              className="min-w-0 flex-1 rounded-lg border border-stone-700 bg-stone-950 px-2 py-1 font-mono text-sm"
              value={typing ? hexText : current}
              onFocus={() => {
                setHexText(current);
                setTyping(true);
              }}
              onBlur={() => setTyping(false)}
              onChange={(e) => {
                const t = e.target.value.trim();
                setHexText(t);
                const hex = t.startsWith("#") ? t : `#${t}`;
                if (/^#[0-9a-fA-F]{6}$/.test(hex)) setHsv(hexToHsv(hex));
              }}
              aria-label="Hex colour"
            />
            <button
              type="button"
              className="rounded-lg bg-amber-500 px-3 py-1 text-sm font-medium text-stone-950"
              onClick={() => {
                onChange(current);
                setOpen(false);
              }}
            >
              Done
            </button>
          </div>
        </div>
      ) : null}
    </span>
  );
}
