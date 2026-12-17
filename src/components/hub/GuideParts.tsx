"use client";

import { useRef, useState } from "react";
import { copyText, selectText } from "@/lib/copy-text";

export const guideCard = "rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-5";
const card = guideCard;

export function Step({
  n,
  title,
  children,
  done,
}: {
  n: number;
  title: string;
  children: React.ReactNode;
  done?: boolean;
}) {
  return (
    <section className={`${card} mt-4`}>
      <h2 className="flex items-center gap-3 text-lg font-semibold">
        <span
          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-base ${
            done
              ? "bg-emerald-500 text-stone-950"
              : "bg-amber-500 text-stone-950"
          }`}
        >
          {done ? "✓" : n}
        </span>
        {title}
      </h2>
      <div className="mt-3 space-y-3 text-[15px] leading-relaxed">
        {children}
      </div>
    </section>
  );
}

export function Copyable({ text, label }: { text: string; label: string }) {
  // Which text was copied: if the command changes afterwards, it no longer says "Copied".
  const [copied, setCopied] = useState<string | null>(null);
  const [manual, setManual] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  return (
    <div>
      <div ref={box} className="break-all rounded-xl bg-black px-4 py-3 font-mono text-lg text-amber-300">
        {text}
      </div>
      <button
        type="button"
        className="mt-1 text-sm text-amber-400"
        onClick={() => {
          const wanted = text;
          void copyText(wanted).then((ok) => {
            if (ok) {
              setManual(false);
              setCopied(wanted);
            } else {
              setCopied(null);
              setManual(true);
              selectText(box.current);
            }
          });
        }}
      >
        {copied === text ? "Copied ✓" : label}
      </button>
      {manual && copied !== text ? (
        <p className="mt-1 text-xs text-[var(--muted)]">This browser won&rsquo;t copy here. The text is selected: press and hold (or Ctrl+C) to copy it.</p>
      ) : null}
    </div>
  );
}

/** Rows of "Setting: what to choose" for the Raspberry Pi Imager step. */
export function Settings({ rows }: { rows: [string, React.ReactNode][] }) {
  return (
    <dl className="divide-y divide-[var(--line)] rounded-xl border border-[var(--line)]">
      {rows.map(([k, v]) => (
        <div
          key={k}
          className="grid grid-cols-[8.5rem_1fr] gap-3 px-3 py-2 text-sm"
        >
          <dt className="text-[var(--muted)]">{k}</dt>
          <dd>{v}</dd>
        </div>
      ))}
    </dl>
  );
}

