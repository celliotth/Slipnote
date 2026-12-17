/**
 * Burn-in protection for the TV hub. Pure functions of the clock, so every screen behaves the same
 * and the rules can be tested without a browser.
 */

export interface ScreenCareSettings {
  pixelShift: boolean;
  swapHours: number;
  photoBreakMinutes: number;
  quietStart: string;
  quietEnd: string;
}

/** "HH:mm" to minutes after midnight, or null when it isn't a valid time. */
export function parseHm(value: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(value.trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 23 || min > 59) return null;
  return h * 60 + min;
}

/** True inside quiet hours. Handles ranges that cross midnight (e.g. 23:00 to 05:30). */
export function isQuietTime(minuteOfDay: number, quietStart: string, quietEnd: string): boolean {
  const start = parseHm(quietStart);
  const end = parseHm(quietEnd);
  if (start === null || end === null || start === end) return false;
  return start < end
    ? minuteOfDay >= start && minuteOfDay < end
    : minuteOfDay >= start || minuteOfDay < end;
}

/**
 * Minutes since night mode last ended, or null with no night mode. The screen starts the day awake
 * (the calendar, not the screensaver), as if someone had just walked past when night mode ended.
 */
export function minutesSinceQuietEnd(minuteOfDay: number, quietStart: string, quietEnd: string): number | null {
  const start = parseHm(quietStart);
  const end = parseHm(quietEnd);
  if (start === null || end === null || start === end || isQuietTime(minuteOfDay, quietStart, quietEnd)) return null;
  return (minuteOfDay - end + 1440) % 1440;
}

/** How far to nudge the whole layout, in pixels. Changes every 3 minutes and stays within ±maxPx. */
export function pixelShiftOffset(epochMs: number, maxPx = 6): { x: number; y: number } {
  const step = Math.floor(epochMs / (3 * 60_000));
  // A small fixed walk around a circle: every position is visited, none twice in a row.
  const angle = (step * 137.5 * Math.PI) / 180;
  const radius = maxPx * (0.4 + 0.6 * ((step * 7) % 10) / 9);
  return { x: Math.round(Math.cos(angle) * radius), y: Math.round(Math.sin(angle) * radius) };
}

/**
 * A bigger, slower move on top of the 3-minute nudge: every 30 minutes the whole layout settles
 * somewhere new within ±maxVmin (in vmin, so it scales with the screen), so clock digits and grid
 * lines never sit on the same pixels for long.
 */
export function layoutDrift(epochMs: number, maxVmin = DRIFT_VMIN): { x: number; y: number } {
  const step = Math.floor(epochMs / (30 * 60_000));
  // Walk the corners and edge middles of a square in a scrambled order (never the same spot twice running).
  const spots = [
    [-1, -1], [1, 0], [0, 1], [-1, 0], [1, 1], [0, -1], [-1, 1], [1, -1], [0, 0],
  ] as const;
  const [x, y] = spots[((step % spots.length) + spots.length) % spots.length];
  return { x: x * maxVmin, y: y * maxVmin };
}

/**
 * How much the layout shrinks while it moves, so a moved edge never leaves the screen: shrinking by
 * 3% frees 1.5% of each side, at least 1.5vmin, which holds the drift (0.7vmin) plus the 6px nudge
 * on any screen 750 pixels or more across its short side.
 */
export const DRIFT_SCALE = 0.97;
export const DRIFT_VMIN = 0.7;

/** Whether the photo and calendar sides are swapped right now. */
export function sidesSwapped(epochMs: number, swapHours: number): boolean {
  if (!swapHours || swapHours <= 0) return false;
  return Math.floor(epochMs / (swapHours * 3_600_000)) % 2 === 1;
}

/** Full-screen photo break at the top of each hour, for photoBreakMinutes minutes. */
export function inPhotoBreak(minuteOfHour: number, photoBreakMinutes: number): boolean {
  return photoBreakMinutes > 0 && minuteOfHour < Math.min(photoBreakMinutes, 30);
}

/** Where the small night clock sits, in percent of the screen. Moves every minute. */
export function nightClockPosition(epochMs: number): { left: number; top: number } {
  const step = Math.floor(epochMs / 60_000);
  return { left: 10 + ((step * 37) % 61), top: 10 + ((step * 53) % 71) };
}

/** Colours given to calendars that don't have one set. Chosen to read well on a dark screen. */
export const HUB_PALETTE = [
  "#f59e0b",
  "#38bdf8",
  "#a78bfa",
  "#34d399",
  "#f472b6",
  "#fb7185",
  "#facc15",
  "#2dd4bf",
  "#c084fc",
  "#60a5fa",
];

export function calendarColor(saved: string, index: number): string {
  return /^#[0-9a-fA-F]{6}$/.test(saved) ? saved : HUB_PALETTE[index % HUB_PALETTE.length]!;
}

/**
 * Which of the Wi-Fi card's four spots to use, changing every ten minutes, so the same pixels
 * never hold a sharp black-and-white pattern for long. Each look has its own set of spots.
 */
export function wifiSpot(epochMs: number, spots = 4): number {
  return Math.floor(epochMs / 600_000) % spots;
}

/**
 * The bottom row (cam, front door and Wi-Fi QR) moves between left, middle and right every few
 * minutes, the same idea as the clock and weather trading corners, so no edge burns in.
 */
export const ROW_MOVE_MS = 5 * 60_000;
export function rowSpot(epochMs: number): 0 | 1 | 2 {
  return (((Math.floor(epochMs / ROW_MOVE_MS) % 3) + 3) % 3) as 0 | 1 | 2;
}

/** How much one small grey webcam pixel must change (0-255, after taking out overall brightness). */
export const PIXEL_CHANGE = 22;
/**
 * In a dark room the whole picture is dim and a person moving changes pixels much less, so the bar
 * drops with the picture's brightness (down to this), instead of missing someone at 6 in the morning.
 */
export const PIXEL_CHANGE_DARK = 9;

/** The webcam change bar for a picture of this average brightness (0-255). */
export function pixelChangeFor(mean: number): number {
  return Math.max(PIXEL_CHANGE_DARK, Math.min(PIXEL_CHANGE, Math.round(mean * 0.3)));
}
