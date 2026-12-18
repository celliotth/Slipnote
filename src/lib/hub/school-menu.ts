import { DateTime } from "luxon";

/**
 * School menus from MealViewer (schools.mealviewer.com). Its public API takes the school's name
 * from the page link and a date range, and returns each day's meals ("blocks") with food items.
 */

/** The school's name from its MealViewer link ("…/school/BixbyMiddleSchool"), or the bare name. */
export function mealViewerSchool(input: string): string | null {
  const t = input.trim();
  if (!t) return null;
  let name = t;
  const m = /mealviewer\.com\/school\/([^/?#\s]+)/i.exec(t);
  if (m) {
    try {
      name = decodeURIComponent(m[1]!);
    } catch {
      return null;
    }
  }
  else if (/[/:]/.test(t)) return null;
  name = name.replace(/\s+/g, "");
  return /^[A-Za-z0-9_.-]{2,100}$/.test(name) ? name : null;
}

export interface SchoolMeal {
  /** As MealViewer names it: "Lunch", "Breakfast". */
  meal: string;
  items: string;
}

/** Read a field whatever its capitalisation (the API has used both camelCase and PascalCase). */
function field(o: unknown, name: string): unknown {
  if (!o || typeof o !== "object") return undefined;
  const rec = o as Record<string, unknown>;
  if (name in rec) return rec[name];
  const lower = name.toLowerCase();
  const key = Object.keys(rec).find((k) => k.toLowerCase() === lower);
  return key ? rec[key] : undefined;
}
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : Array.isArray(field(v, "data")) ? (field(v, "data") as unknown[]) : []);

/** "2026-12-14T00:00:00", "12/14/2026", ... as yyyy-MM-dd, or null. */
function dayKey(v: unknown): string | null {
  if (typeof v !== "string" || !v.trim()) return null;
  const iso = /^(\d{4}-\d{2}-\d{2})/.exec(v);
  if (iso) return iso[1]!;
  const us = DateTime.fromFormat(v.trim().split(" ")[0]!, "M/d/yyyy");
  if (us.isValid) return us.toISODate();
  const any = DateTime.fromJSDate(new Date(v));
  return any.isValid ? any.toISODate() : null;
}

// Headings and filler MealViewer lists as items.
const SKIP = /^(choice of:?|or|and|milk|choice of milk|assorted milk|.*\bmilk choice\b.*)$/i;

/**
 * Turn a MealViewer response into meals by date, keeping only the meals asked for
 * (matched by name, so "lunch" keeps "Lunch" and "Elementary Lunch").
 */
export function parseMealViewer(json: unknown, wanted: string[]): Map<string, SchoolMeal[]> {
  const want = wanted.map((w) => w.toLowerCase()).filter(Boolean);
  const out = new Map<string, SchoolMeal[]>();
  const seen = new Map<string, Set<string>>();
  for (const sched of list(field(json, "menuSchedules"))) {
    const date = dayKey(field(field(sched, "dateInformation"), "dateFull")) ?? dayKey(field(sched, "dateFull"));
    if (!date) continue;
    for (const block of list(field(sched, "menuBlocks"))) {
      const meal = String(field(block, "blockName") ?? "").trim();
      if (!meal || !want.some((w) => meal.toLowerCase().includes(w))) continue;
      const items: string[] = [];
      for (const line of list(field(block, "cafeteriaLineList"))) {
        for (const food of list(field(line, "foodItemList"))) {
          const name = String(field(food, "item_Name") ?? "").trim();
          if (name && !SKIP.test(name) && !items.some((x) => x.toLowerCase() === name.toLowerCase())) items.push(name);
        }
      }
      if (!items.length) continue;
      const day = out.get(date) ?? [];
      const existing = day.find((d) => d.meal.toLowerCase() === meal.toLowerCase());
      // Whole food names seen for this day and meal ("Chicken, Rice" is one food, not two).
      const seenKey = `${date}\n${meal.toLowerCase()}`;
      const have = seen.get(seenKey) ?? new Set<string>();
      seen.set(seenKey, have);
      const fresh: string[] = [];
      for (const x of items) {
        if (have.has(x.toLowerCase())) continue;
        have.add(x.toLowerCase());
        fresh.push(x);
      }
      if (existing) {
        // A second block for the same meal: add only foods not already listed.
        if (fresh.length) existing.items += `, ${fresh.join(", ")}`;
      } else day.push({ meal, items: fresh.join(", ") });
      out.set(date, day);
    }
  }
  return out;
}

class MenuError extends Error {}

const cache = new Map<string, { at: number; menu: Map<string, SchoolMeal[]>; error: string | null }>();
const TTL_MS = 6 * 60 * 60_000;
const ERROR_TTL_MS = 30 * 60_000;

/** The school's menu from `from` to `to` (yyyy-MM-dd), cached for six hours. Never throws. */
export async function fetchSchoolMenu(
  school: string,
  from: string,
  to: string,
  wanted: string[],
  opts: { force?: boolean } = {},
): Promise<{ menu: Map<string, SchoolMeal[]>; error: string | null }> {
  const key = `${school}|${from}|${to}|${wanted.join(",")}`;
  const hit = cache.get(key);
  if (!opts.force && hit && Date.now() - hit.at < (hit.error ? ERROR_TTL_MS : TTL_MS)) return hit;
  let result: { menu: Map<string, SchoolMeal[]>; error: string | null };
  try {
    // MealViewer has taken dates both as yyyy-MM-dd and as MM-dd-yyyy with a trailing /0. Try the
    // first, and fall back to the second if it's refused or comes back without a menu list.
    const us = (d: string) => `${d.slice(5, 7)}-${d.slice(8, 10)}-${d.slice(0, 4)}`;
    const base = `https://api.mealviewer.com/api/v4/school/${encodeURIComponent(school)}`;
    let json: unknown = null;
    let status = 0;
    for (const url of [`${base}/${from}/${to}`, `${base}/${us(from)}/${us(to)}/0`]) {
      const res = await fetch(url, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(15_000) });
      status = res.status;
      if (!res.ok) continue;
      const body: unknown = await res.json().catch(() => null);
      if (body && typeof body === "object" && Object.keys(body).some((k) => k.toLowerCase() === "menuschedules")) {
        json = body;
        break;
      }
    }
    if (!json) throw new MenuError(status === 404 ? "MealViewer doesn't know that school." : `MealViewer answered ${status || "with no menu"}.`);
    result = { menu: parseMealViewer(json, wanted), error: null };
  } catch (e) {
    // Our own messages are written for people; network errors ("fetch failed") are not.
    const msg = e instanceof MenuError ? e.message : "MealViewer didn't answer. SlipNote will try again later.";
    // Keep showing the last good menu if there was one.
    result = { menu: hit?.menu ?? new Map(), error: msg };
  }
  if (cache.size > 50) cache.clear();
  cache.set(key, { at: Date.now(), ...result });
  return result;
}
