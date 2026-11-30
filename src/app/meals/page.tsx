"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { clientApi, setCsrfToken } from "@/lib/client-api";

const DAYS = [
  ["dinnerMon", "Mon"],
  ["dinnerTue", "Tue"],
  ["dinnerWed", "Wed"],
  ["dinnerThu", "Thu"],
  ["dinnerFri", "Fri"],
  ["dinnerSat", "Sat"],
  ["dinnerSun", "Sun"],
] as const;

export default function MealsPage() {
  const [weekStart, setWeekStart] = useState("");
  const [dinners, setDinners] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    const me = await clientApi.me();
    if (me.csrfToken) setCsrfToken(me.csrfToken);
    const data = await clientApi.mealWeek();
    setWeekStart(data.weekStart);
    const w = (data.week ?? {}) as Record<string, string>;
    const next: Record<string, string> = {};
    for (const [field] of DAYS) next[field] = w[field] ?? "";
    setDinners(next);
  }, []);

  useEffect(() => {
    load().catch(() => {
      window.location.href = "/login";
    });
  }, [load]);

  async function save(opts: { print?: boolean; addToShopping?: boolean }) {
    await clientApi.saveMealWeek({ weekStart, ...dinners, ...opts });
    setMsg(opts.print ? "Printed" : opts.addToShopping ? "Added to shopping" : "Saved");
    await load();
  }

  return (
    <div className="min-h-dvh bg-stone-950 px-4 py-5 pb-24 text-stone-100">
      <Link href="/" className="text-sm text-amber-400">
        ← Home
      </Link>
      <h1 className="mt-3 text-xl font-semibold">Meal planner</h1>
      <p className="text-sm text-stone-400">Week of {weekStart}</p>
      {msg && <p className="mt-2 text-sm text-emerald-400">{msg}</p>}
      <div className="mt-4 space-y-3">
        {DAYS.map(([field, label]) => (
          <label key={field} className="block">
            <span className="text-xs text-stone-500">{label}</span>
            <input
              className="mt-1 w-full rounded-lg border border-stone-700 bg-stone-900 px-3 py-2 text-sm"
              value={dinners[field] ?? ""}
              onChange={(e) => setDinners((d) => ({ ...d, [field]: e.target.value }))}
              placeholder="Dinner (comma ingredients for shopping)"
            />
          </label>
        ))}
      </div>
      <div className="mt-4 flex flex-col gap-2">
        <button type="button" className="rounded-lg bg-amber-600 py-2 text-sm" onClick={() => save({}).catch(String)}>
          Save week
        </button>
        <button type="button" className="rounded-lg border border-stone-600 py-2 text-sm" onClick={() => save({ print: true }).catch(String)}>
          Print week slip
        </button>
        <button type="button" className="rounded-lg border border-stone-600 py-2 text-sm" onClick={() => save({ addToShopping: true }).catch(String)}>
          Add ingredients to shopping
        </button>
      </div>
    </div>
  );
}