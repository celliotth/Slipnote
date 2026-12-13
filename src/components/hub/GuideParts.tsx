"use client";

import { useState } from "react";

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
  const [copied, setCopied] = useState(false);
  return (
    <div>
      <div className="break-all rounded-xl bg-black px-4 py-3 font-mono text-lg text-amber-300">
        {text}
      </div>
      <button
        type="button"
        className="mt-1 text-sm text-amber-400"
        onClick={() =>
          navigator.clipboard
            ?.writeText(text)
            .then(() => setCopied(true))
            .catch(() => undefined)
        }
      >
        {copied ? "Copied ✓" : label}
      </button>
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

