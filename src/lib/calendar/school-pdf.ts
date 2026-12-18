/**
 * Reads a school's printed year calendar (the PDF parents get) into all-day events:
 *
 * - the "Dates & Holidays" style list (a date or date range, then what it is), and
 * - the coloured day boxes on the month grids, matched to the legend ("No School" grey boxes,
 *   "Early Release Day" outlined boxes, and so on).
 *
 * It works from the PDF's own text and drawing (where each word and each coloured box is), so no AI
 * and nothing leaves the server. A scanned PDF (a picture of a calendar) has neither and yields nothing.
 */

export interface PdfText {
  s: string;
  /** Left edge and baseline, in PDF points (y grows upwards). */
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface PdfBox {
  color: string;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** A straight line drawn on the page (box outlines are made of these). */
export interface PdfLine {
  color: string;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export interface PdfPage {
  texts: PdfText[];
  fills: PdfBox[];
  lines: PdfLine[];
}

export interface SchoolEvent {
  /** First and last day, YYYY-MM-DD, both included. */
  start: string;
  end: string;
  title: string;
  /** Where it came from: "Dates and holidays" (the list) or the legend label it was coloured with. */
  group: string;
}

export interface LegendEntry {
  label: string;
  fill: string | null;
  outline: string | null;
}

export interface SchoolPdfResult {
  events: SchoolEvent[];
  legend: LegendEntry[];
  /** Plain words on what was found, for the review screen. */
  notes: string[];
}

export const LIST_GROUP = "Dates and holidays";

const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
const MONTH_SHORT = MONTHS.map((m) => m.slice(0, 3));
const IGNORED = new Set(["#ffffff", "#fefefe", "#000000"]);

/** Two colours that only differ by rounding ("#0038a8" and "#0038a7") are the same colour. */
export function sameColor(a: string | null, b: string | null): boolean {
  if (!a || !b) return false;
  if (a === b) return true;
  const rgb = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
  const x = rgb(a);
  const y = rgb(b);
  return x.every((v, i) => Number.isFinite(v) && Math.abs(v - y[i]!) <= 6);
}

const pad = (n: number) => String(n).padStart(2, "0");
const iso = (y: number, m: number, d: number) => `${y}-${pad(m)}-${pad(d)}`;
const daysIn = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();
function addDays(date: string, n: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? s[Math.floor(s.length / 2)]! : 0;
};
const cx = (t: PdfText) => t.x + t.w / 2;
const cy = (t: PdfText) => t.y + t.h / 2;

// ---------------------------------------------------------------- Words the PDF font lost

/**
 * Some PDF fonts drop letters they draw as one shape ("Th", "ffi"), so "Teacher" comes out as
 * "eacher" and "Offices" as "Oces". Put them back when the result is a word the page (or this list)
 * knows and the broken one isn't.
 */
const KNOWN_WORDS =
  "teacher teachers thanksgiving thursday tuesday third three thirteenth the then there these they this those through thru test testing term track trip tour today tomorrow time times the theatre theater thespian office offices staff staffing official first fifth field fiction efficient difficult affairs offline traffic final fine finals finish financial flag fly flu reflection flex".split(
    " ",
  );
const LOST = ["T", "Th", "th", "ffi", "ff", "fi", "fl", "ffl", "h"];

export function repairWords(text: string, vocabulary: Set<string>): string {
  const known = (w: string) => vocabulary.has(w.toLowerCase()) || KNOWN_WORDS.includes(w.toLowerCase());
  return text.replace(/[A-Za-z]+/g, (word) => {
    // The broken spelling is on the page too, so only the built-in list can vouch for a word as is.
    if (KNOWN_WORDS.includes(word.toLowerCase()) || word.length < 3) return word;
    for (let at = 0; at <= word.length; at++) {
      for (const piece of LOST) {
        const fixed = word.slice(0, at) + piece + word.slice(at);
        if (!known(fixed)) continue;
        // Keep a capital at the start: "eacher" -> "Teacher", "Oces" -> "Offices".
        return at === 0 && /^[A-Z]/.test(piece) ? fixed : at === 0 ? fixed[0]!.toUpperCase() + fixed.slice(1) : fixed;
      }
    }
    return word;
  });
}

// ---------------------------------------------------------------- Dates in the list

const MONTH_WORD = `(?:${MONTH_SHORT.join("|")})[a-z]*\\.?`;
const ONE_DATE = `(?:\\d{1,2}/\\d{1,2}(?:/\\d{2,4})?|${MONTH_WORD}\\s+\\d{1,2})`;
const DATE_TOKEN = new RegExp(`^(${ONE_DATE})(?:\\s*[-–]\\s*(${ONE_DATE}|\\d{1,2}))?$`, "i");
/** A date (or range) and its title drawn as one piece of text: "8/17 First day of school". */
const DATE_LEAD = new RegExp(`^(${ONE_DATE}(?:\\s*[-–]\\s*(?:${ONE_DATE}|\\d{1,2}))?)\\s+(\\S.*)$`, "i");

/** Split "8/17 First day of school" into a date piece and a title piece, placed where each was drawn. */
function splitDateLead(t: PdfText): [PdfText, PdfText] | null {
  const s = t.s.trim();
  if (DATE_TOKEN.test(s)) return null;
  const m = s.match(DATE_LEAD);
  if (!m || !/[A-Za-z]/.test(m[2]!)) return null;
  const charW = t.w / Math.max(1, s.length);
  const titleAt = s.length - m[2]!.length;
  return [
    { ...t, s: m[1]!, w: charW * m[1]!.length },
    { ...t, s: m[2]!, x: t.x + charW * titleAt, w: charW * m[2]!.length },
  ];
}

function readOne(token: string, fallbackMonth?: number): { m: number; d: number; y?: number } | null {
  const slash = token.match(/^(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?$/);
  if (slash) {
    const y = slash[3] ? Number(slash[3].length === 2 ? `20${slash[3]}` : slash[3]) : undefined;
    return { m: Number(slash[1]), d: Number(slash[2]), y };
  }
  const word = token.match(new RegExp(`^(${MONTH_WORD})\\s+(\\d{1,2})$`, "i"));
  if (word) return { m: MONTH_SHORT.indexOf(word[1]!.slice(0, 3).toLowerCase()) + 1, d: Number(word[2]) };
  if (/^\d{1,2}$/.test(token) && fallbackMonth) return { m: fallbackMonth, d: Number(token) };
  return null;
}

/** "8/17", "10/15 - 10/16", "12/21-1/1", "Mar 15 - 19" as a first and last date. */
export function parseDateToken(token: string, yearOf: (month: number) => number): { start: string; end: string } | null {
  const m = token.trim().match(DATE_TOKEN);
  if (!m) return null;
  const a = readOne(m[1]!);
  if (!a || a.m < 1 || a.m > 12) return null;
  const b = m[2] ? readOne(m[2], a.m) : a;
  if (!b || b.m < 1 || b.m > 12) return null;
  const ay = a.y ?? yearOf(a.m);
  const by = b.y ?? (b.m < a.m ? ay + 1 : ay);
  if (a.d < 1 || a.d > daysIn(ay, a.m) || b.d < 1 || b.d > daysIn(by, b.m)) return null;
  const start = iso(ay, a.m, a.d);
  const end = iso(by, b.m, b.d);
  return end >= start ? { start, end } : null;
}

// ---------------------------------------------------------------- Geometry helpers

/** The colour drawn across the middle of a region: the smallest coloured box that covers it. */
function fillAt(fills: PdfBox[], x: number, y: number, maxArea: number): string | null {
  let best: PdfBox | null = null;
  for (const f of fills) {
    if (IGNORED.has(f.color)) continue;
    if (x < f.x0 || x > f.x1 || y < f.y0 || y > f.y1) continue;
    const area = (f.x1 - f.x0) * (f.y1 - f.y0);
    if (area > maxArea) continue;
    if (!best || area < (best.x1 - best.x0) * (best.y1 - best.y0)) best = f;
  }
  return best?.color ?? null;
}

/** The colour of lines running along at least three sides of a box (an outlined box). */
function outlineOf(lines: PdfLine[], box: { x0: number; y0: number; x1: number; y1: number }): string | null {
  const w = box.x1 - box.x0;
  const h = box.y1 - box.y0;
  const tolX = Math.max(1.5, w * 0.28);
  const tolY = Math.max(1.5, h * 0.28);
  const sides = new Map<string, Set<string>>();
  const mark = (color: string, side: string) => {
    const key = [...sides.keys()].find((k) => sameColor(k, color)) ?? color;
    if (!sides.has(key)) sides.set(key, new Set());
    sides.get(key)!.add(side);
  };
  for (const l of lines) {
    if (IGNORED.has(l.color)) continue;
    const horizontal = Math.abs(l.y1 - l.y0) < 0.8;
    const vertical = Math.abs(l.x1 - l.x0) < 0.8;
    if (horizontal) {
      const lo = Math.min(l.x0, l.x1);
      const hi = Math.max(l.x0, l.x1);
      if (Math.min(hi, box.x1) - Math.max(lo, box.x0) < w * 0.5) continue;
      if (Math.abs(l.y0 - box.y0) <= tolY) mark(l.color, "bottom");
      if (Math.abs(l.y0 - box.y1) <= tolY) mark(l.color, "top");
    } else if (vertical) {
      const lo = Math.min(l.y0, l.y1);
      const hi = Math.max(l.y0, l.y1);
      if (Math.min(hi, box.y1) - Math.max(lo, box.y0) < h * 0.5) continue;
      if (Math.abs(l.x0 - box.x0) <= tolX) mark(l.color, "left");
      if (Math.abs(l.x0 - box.x1) <= tolX) mark(l.color, "right");
    }
  }
  for (const [color, s] of sides) if (s.size >= 3) return color;
  return null;
}

/**
 * The box framing a piece of text: the nearest vertical lines to its left and right and horizontal
 * lines above and below, when they are about one cell apart. Null when the text isn't framed.
 */
function cellAround(lines: PdfLine[], t: PdfText, colPitch: number, rowPitch: number) {
  const fits = (size: number, pitch: number) => size >= pitch * 0.7 && size <= pitch * 1.3;
  let left = -Infinity;
  let right = Infinity;
  let bottom = -Infinity;
  let top = Infinity;
  const midX = cx(t);
  const midY = cy(t);
  for (const l of lines) {
    if (Math.abs(l.x1 - l.x0) < 0.8) {
      // A vertical line beside the text, running past its middle.
      if (Math.min(l.y0, l.y1) > midY || Math.max(l.y0, l.y1) < midY) continue;
      if (l.x0 <= t.x + 0.5 && l.x0 > left) left = l.x0;
      if (l.x0 >= t.x + t.w - 0.5 && l.x0 < right) right = l.x0;
    } else if (Math.abs(l.y1 - l.y0) < 0.8) {
      if (Math.min(l.x0, l.x1) > midX || Math.max(l.x0, l.x1) < midX) continue;
      if (l.y0 <= t.y + 0.5 && l.y0 > bottom) bottom = l.y0;
      if (l.y0 >= t.y + t.h - 0.5 && l.y0 < top) top = l.y0;
    }
  }
  if (!fits(right - left, colPitch) || !fits(top - bottom, rowPitch)) return null;
  return { x0: left, x1: right, y0: bottom, y1: top };
}

// ---------------------------------------------------------------- The legend

/** Legend entries: a short label with a small coloured or outlined box just to its left. */
function findLegend(page: PdfPage, skip: Set<PdfText>): LegendEntry[] {
  const out: LegendEntry[] = [];
  for (const t of page.texts) {
    if (skip.has(t) || MONTH_HEADER.test(t.s.trim()) || !/[a-z]{3}/i.test(t.s) || t.s.length > 60) continue;
    const midY = cy(t);
    // A swatch: a coloured box ending just left of the label, about as tall as the text or a bit more.
    const swatch = page.fills.find(
      (f) =>
        !IGNORED.has(f.color) &&
        f.x1 <= t.x + 1 &&
        t.x - f.x1 < 30 &&
        f.y0 <= midY &&
        f.y1 >= midY &&
        f.x1 - f.x0 >= 6 &&
        f.x1 - f.x0 <= 80 &&
        f.y1 - f.y0 <= 40,
    );
    if (swatch) {
      // An outlined and filled swatch (a coloured box with a border) still reads by its fill.
      out.push({ label: t.s.trim(), fill: swatch.color, outline: null });
      continue;
    }
    // An outlined swatch: lines forming a box just left of the label.
    const near = page.lines.filter((l) => {
      const lx = Math.max(l.x0, l.x1);
      const ly0 = Math.min(l.y0, l.y1);
      const ly1 = Math.max(l.y0, l.y1);
      return !IGNORED.has(l.color) && lx <= t.x + 1 && t.x - lx < 30 && ly0 <= midY + 20 && ly1 >= midY - 20 && Math.max(l.x0, l.x1) - Math.min(l.x0, l.x1) <= 80;
    });
    if (near.length >= 3) {
      const box = {
        x0: Math.min(...near.map((l) => Math.min(l.x0, l.x1))),
        x1: Math.max(...near.map((l) => Math.max(l.x0, l.x1))),
        y0: Math.min(...near.map((l) => Math.min(l.y0, l.y1))),
        y1: Math.max(...near.map((l) => Math.max(l.y0, l.y1))),
      };
      if (box.x1 - box.x0 >= 6 && box.y1 - box.y0 >= 4 && box.y0 <= midY && box.y1 >= midY) {
        const outline = outlineOf(near, box);
        if (outline) out.push({ label: t.s.trim(), fill: null, outline });
      }
    }
  }
  // One entry per look (the first label wins).
  return out.filter((e, i) => out.findIndex((o) => sameColor(o.fill, e.fill) || sameColor(o.outline, e.outline)) === i);
}

// ---------------------------------------------------------------- Month grids

interface GridDay {
  date: string;
  t: PdfText;
}

const MONTH_HEADER = new RegExp(`^(${MONTHS.join("|")})\\s+(\\d{4})$`, "i");

interface Area {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

function findGridDays(page: PdfPage): { days: GridDay[]; headers: PdfText[]; colPitch: number; rowPitch: number; areas: Area[] } {
  const headerRe = MONTH_HEADER;
  const headers = page.texts.filter((t) => headerRe.test(t.s.trim()));
  const numbers = page.texts.filter((t) => /^\d{1,2}$/.test(t.s.trim()));
  // Which month each number belongs to: the nearest header above it, by sideways distance first.
  const byMonth = new Map<PdfText, PdfText[]>();
  for (const n of numbers) {
    let best: PdfText | null = null;
    let score = Infinity;
    for (const h of headers) {
      if (h.y < n.y) continue;
      const dy = h.y - n.y;
      const dx = Math.abs(cx(h) - cx(n));
      const s = dx * 3 + dy;
      if (s < score) {
        score = s;
        best = h;
      }
    }
    if (!best) continue;
    if (!byMonth.has(best)) byMonth.set(best, []);
    byMonth.get(best)!.push(n);
  }
  const days: GridDay[] = [];
  const areas: Area[] = [];
  const colGaps: number[] = [];
  const rowGaps: number[] = [];
  for (const [h, nums] of byMonth) {
    const [, name, year] = h.s.trim().match(headerRe)!;
    const month = MONTHS.indexOf(name!.toLowerCase()) + 1;
    // Read in page order (top row first, left to right), so the first "1" is this month's.
    nums.sort((a, b) => b.y - a.y || a.x - b.x);
    // The month's area (heading to last row), so its weekday names aren't read as list words.
    areas.push({
      x0: Math.min(h.x, ...nums.map((n) => n.x)) - 4,
      x1: Math.max(h.x + h.w, ...nums.map((n) => n.x + n.w)) + 4,
      y0: Math.min(...nums.map((n) => n.y)) - 4,
      y1: h.y + h.h + 2,
    });
    const used = new Set<number>();
    let last = 0;
    // Some grids start with the last days of the month before (29 30 31 1 2 ...): skip those.
    const firstOne = nums.findIndex((n) => n.s.trim() === "1");
    if (firstOne > 0 && nums.slice(0, firstOne).every((n) => Number(n.s) > 20)) nums.splice(0, firstOne);
    for (const n of nums) {
      const d = Number(n.s);
      // Some grids show the next month's first days greyed out after the last day: stop there.
      if (d < 1 || d > daysIn(Number(year), month) || used.has(d) || d < last) continue;
      used.add(d);
      last = d;
      days.push({ date: iso(Number(year), month, d), t: n });
    }
    // Spacing between neighbouring days, to size each day's box.
    const rows = new Map<number, PdfText[]>();
    for (const n of nums) {
      const key = Math.round(n.y);
      if (!rows.has(key)) rows.set(key, []);
      rows.get(key)!.push(n);
    }
    const ys = [...rows.keys()].sort((a, b) => b - a);
    for (let i = 1; i < ys.length; i++) rowGaps.push(ys[i - 1]! - ys[i]!);
    for (const r of rows.values()) {
      r.sort((a, b) => cx(a) - cx(b));
      for (let i = 1; i < r.length; i++) colGaps.push(cx(r[i]!) - cx(r[i - 1]!));
    }
  }
  return { days, headers, areas, colPitch: median(colGaps.filter((g) => g > 2)), rowPitch: median(rowGaps.filter((g) => g > 2)) };
}

// ---------------------------------------------------------------- The whole page

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

export function readSchoolCalendar(pages: PdfPage[], today = new Date()): SchoolPdfResult {
  const events: SchoolEvent[] = [];
  const legendAll: LegendEntry[] = [];
  const notes: string[] = [];
  const vocabulary = new Set<string>();
  for (const p of pages) for (const t of p.texts) for (const w of t.s.match(/[A-Za-z]+/g) ?? []) vocabulary.add(w.toLowerCase());

  // Which year each month falls in: the month headings on the page itself first, then any month
  // heading in the document, then the school year the document names ("2027-28") or its headings
  // imply ("September 2027"), and only then the school year around today.
  const grids = pages.map((page) => findGridDays(page));
  const headingYears = (headers: PdfText[]) => {
    const out = new Map<number, number>();
    for (const h of headers) {
      const m = h.s.trim().match(/^(\w+)\s+(\d{4})$/);
      const month = m ? MONTHS.indexOf(m[1]!.toLowerCase()) + 1 : 0;
      if (month) out.set(month, Number(m![2]));
    }
    return out;
  };
  const docMonthYear = new Map<number, number>();
  for (const g of grids) for (const [m, y] of headingYears(g.headers)) if (!docMonthYear.has(m)) docMonthYear.set(m, y);
  const schoolYear = (() => {
    const all = pages.flatMap((p) => p.texts.map((t) => t.s)).join(" ");
    // "2027-28" or "2027-2028": the second year must be the next one ("2026-12-01" is a date).
    for (const sy of all.matchAll(/\b(20\d\d)\s*[-–/]\s*(?:20)?(\d\d)\b/g)) {
      if (Number(sy[2]) === (Number(sy[1]) + 1) % 100) return Number(sy[1]);
    }
    const fromHeadings = [...docMonthYear].map(([m, y]) => (m >= 7 ? y : y - 1));
    if (fromHeadings.length) return median(fromHeadings);
    return today.getUTCMonth() + 1 >= 6 ? today.getUTCFullYear() : today.getUTCFullYear() - 1;
  })();

  // First the lists and legends of every page, so a legend on one page can mark the grids of another.
  const pageLegends: LegendEntry[][] = [];
  pages.forEach((page, pageIndex) => {
    const grid = grids[pageIndex]!;
    const monthYear = headingYears(grid.headers);
    const yearOf = (month: number) => monthYear.get(month) ?? docMonthYear.get(month) ?? (month >= 7 ? schoolYear : schoolYear + 1);

    // The list: a date (or range) with words to its right on the same line.
    const inGrid = (t: PdfText) => grid.areas.some((a) => cx(t) >= a.x0 && cx(t) <= a.x1 && cy(t) >= a.y0 && cy(t) <= a.y1);
    const used = new Set<PdfText>([...grid.days.map((d) => d.t), ...grid.headers, ...page.texts.filter(inGrid)]);
    // A date and its title drawn as one piece of text is read as the two pieces it holds.
    const pool: PdfText[] = [];
    const splitFrom = new Map<PdfText, PdfText>();
    for (const t of page.texts) {
      const parts = used.has(t) ? null : splitDateLead(t);
      if (!parts) {
        pool.push(t);
        continue;
      }
      for (const part of parts) {
        splitFrom.set(part, t);
        pool.push(part);
      }
    }
    const take = (t: PdfText) => {
      used.add(t);
      const whole = splitFrom.get(t);
      if (whole) used.add(whole);
    };
    const isDate = (t: PdfText) => DATE_TOKEN.test(t.s.trim());
    const dateItems = pool.filter((t) => !used.has(t) && isDate(t));
    for (const d of dateItems) {
      const range = parseDateToken(d.s, yearOf);
      if (!range) continue;
      const midY = cy(d);
      const sameRow = (t: PdfText) => Math.abs(cy(t) - midY) <= Math.max(3, d.h * 0.6);
      // The next date on the same line starts the next entry: the title stops before it.
      const nextDate = Math.min(...dateItems.filter((o) => o !== d && o.x > d.x && sameRow(o)).map((o) => o.x));
      const words = pool
        .filter((t) => t !== d && !used.has(t) && t.x > d.x + d.w - 1 && t.x < nextDate && sameRow(t) && t.x - (d.x + d.w) < 260)
        .filter((t) => !isDate(t))
        .sort((a, b) => a.x - b.x);
      // Stop at a big gap (the next column of the page).
      const line: PdfText[] = [];
      let right = d.x + d.w;
      for (const t of words) {
        if (t.x - right > 60) break;
        line.push(t);
        right = t.x + t.w;
      }
      const title = repairWords(line.map((t) => t.s.trim()).filter(Boolean).join(" ").replace(/\s+/g, " "), vocabulary);
      if (!title) continue;
      take(d);
      line.forEach(take);
      events.push({ ...range, title, group: LIST_GROUP });
    }

    const legend = findLegend(page, used).map((e) => ({ ...e, label: repairWords(e.label, vocabulary) }));
    legendAll.push(...legend);
    pageLegends.push(legend);
  });

  // Then each day box's colour or outline, matched to its page's legend and then the document's.
  const docLegend: LegendEntry[] = [];
  for (const e of legendAll) if (!docLegend.some((d) => norm(d.label) === norm(e.label))) docLegend.push(e);
  pages.forEach((page, pageIndex) => {
    const grid = grids[pageIndex]!;
    const own = pageLegends[pageIndex]!;
    // The page's own legend wins: another page's entry is left out if it has the same label or uses
    // a colour or outline this page already gives a meaning.
    const clashes = (d: LegendEntry) =>
      own.some((o) => norm(o.label) === norm(d.label) || sameColor(o.fill, d.fill) || sameColor(o.outline, d.outline));
    const fromDoc = docLegend.filter((d) => !clashes(d));
    const legend = [...own, ...fromDoc];
    // One meaning for a box's fill and one for its outline (they can differ): this page's legend
    // first, so a near-identical colour from another page's legend never adds a second label.
    const meaning = (match: (e: LegendEntry) => boolean) => own.find(match) ?? fromDoc.find(match);
    if (!legend.length || !grid.days.length || !grid.colPitch || !grid.rowPitch) return;
    const halfW = grid.colPitch / 2;
    const halfH = grid.rowPitch / 2;
    const marked: SchoolEvent[] = [];
    for (const day of grid.days) {
      const x = cx(day.t);
      const y = cy(day.t);
      const fill = fillAt(page.fills, x, y, grid.colPitch * grid.rowPitch * 6);
      // The cell around the number, from the lines drawn closest around it (numbers often sit in a
      // corner of their cell), or a cell centred on the number where no lines frame it.
      const cell = cellAround(page.lines, day.t, grid.colPitch, grid.rowPitch);
      const outline =
        (cell && outlineOf(page.lines, cell)) || outlineOf(page.lines, { x0: x - halfW, x1: x + halfW, y0: y - halfH, y1: y + halfH });
      const byFill = meaning((e) => sameColor(e.fill, fill));
      const byOutline = meaning((e) => sameColor(e.outline, outline));
      for (const e of new Set([byFill, byOutline])) {
        if (e) marked.push({ start: day.date, end: day.date, title: e.label, group: e.label });
      }
    }
    // Days in a row with the same mark become one event ("No School" Dec 21-23).
    marked.sort((a, b) => a.group.localeCompare(b.group) || a.start.localeCompare(b.start));
    let prev: SchoolEvent | null = null;
    for (const m of marked) {
      if (prev && prev.group === m.group && addDays(prev.end, 1) === m.start) prev.end = m.start;
      else {
        prev = { ...m };
        events.push(prev);
      }
    }
  });

  // A coloured day that the list already explains ("Fall Break - No School" on a grey day) needs no
  // second "No School" event on the same days.
  const list = events.filter((e) => e.group === LIST_GROUP);
  const covered = (date: string, label: string) =>
    list.some((l) => l.start <= date && l.end >= date && norm(l.title).includes(norm(label)));
  const out: SchoolEvent[] = [];
  for (const e of events) {
    if (e.group === LIST_GROUP) {
      out.push(e);
      continue;
    }
    // Split a coloured run around the days the list covers.
    let runStart: string | null = null;
    for (let d = e.start; d <= e.end; d = addDays(d, 1)) {
      if (covered(d, e.title)) {
        if (runStart) out.push({ ...e, start: runStart, end: addDays(d, -1) });
        runStart = null;
      } else if (!runStart) runStart = d;
    }
    if (runStart) out.push({ ...e, start: runStart });
  }
  out.sort((a, b) => a.start.localeCompare(b.start) || a.title.localeCompare(b.title));

  if (!pages.some((p) => p.texts.length)) notes.push("This PDF has no text in it (it is probably a scan or a photo), so nothing could be read.");
  else if (!out.length) notes.push("No dates were found. This reader understands a list of dates (like 8/17 or 12/21 - 1/1) and month grids with a colour legend.");
  if (legendAll.length) notes.push(`Legend: ${legendAll.map((l) => l.label).join(", ")}.`);
  return { events: out, legend: legendAll, notes };
}
