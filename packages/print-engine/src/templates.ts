import { BRAND } from "@slipnote/config";
import { checkbox, divider, padCenter, wrapText } from "./columns";

/** "Good job completing 3 tasks yesterday!" - nothing at all when there is nothing to celebrate. */
export function goodJobLine(count: number | undefined): string | null {
  if (!count || count < 1) return null;
  return `Good job completing ${count} task${count === 1 ? "" : "s"} yesterday!`;
}

/** Double-size text fits half as many characters per line, so wrap and centre it at half width. */
function bigCentered(text: string, cols: number): string {
  const w = Math.max(8, Math.floor(cols / 2));
  return wrapText(text.trim() || " ", w)
    .map((line) => padCenter(line, w))
    .join("\n");
}

function bigLeft(text: string, cols: number): string {
  return wrapText(text.trim() || " ", Math.max(8, Math.floor(cols / 2))).join("\n");
}
import { format } from "date-fns";
import {
  type ReceiptBlock,
  type ReceiptDocument,
  imageBlock,
  textBlock,
  documentToLegacyLines,
} from "./receipt-blocks";
import type { BitonalImage } from "./raster";
import { encodeQrWithFallback, parseQrMatrix, qrModulePx } from "./qrcode-escpos";
import { qrModulesToBitonal } from "./raster";

export interface ReceiptBuildResult {
  document: ReceiptDocument;
  /** Text lines for backward-compatible APIs */
  displayLines: string[];
  columns: number;
  title: string;
  qrMethod?: "native" | "raster";
}

function finalize(doc: ReceiptDocument): ReceiptBuildResult {
  return {
    document: doc,
    displayLines: documentToLegacyLines(doc),
    columns: doc.columns,
    title: doc.title,
  };
}

export function formatShoppingListReceipt(input: {
  header?: string;
  subtitle?: string;
  columns: number;
  printedAt?: Date;
  groups: { aisle: string; items: { title: string; done: boolean }[] }[];
}): ReceiptBuildResult {
  const cols = input.columns;
  const now = input.printedAt ?? new Date();
  const blocks = [
    textBlock(padCenter(input.header ?? BRAND.receiptHeader, cols), "center"),
    textBlock(padCenter(input.subtitle ?? "Shopping list", cols), "center"),
    textBlock(format(now, "EEE, MMM d yyyy · h:mm a"), "center"),
    { type: "divider" as const },
  ];
  for (const group of input.groups) {
    blocks.push(textBlock(padCenter(group.aisle, cols), "bold"));
    for (const item of group.items) {
      for (const line of checkbox(item.done, item.title, cols)) {
        blocks.push(textBlock(line, "normal"));
      }
    }
    if (group.items.length === 0) {
      blocks.push(textBlock("(empty)", "normal"));
    }
  }
  if (input.groups.length === 0) {
    blocks.push(textBlock("(nothing to buy)", "normal"));
  }
  blocks.push({ type: "divider" as const });
  blocks.push(textBlock(BRAND.tagline, "center"));
  return finalize({
    blocks,
    columns: cols,
    title: input.subtitle ?? "Shopping",
  });
}

export function formatTodoItemReceipt(input: {
  header?: string;
  subtitle?: string;
  items: { title: string; done: boolean; dueAt?: Date | null }[];
  columns: number;
  printedAt?: Date;
}): ReceiptBuildResult {
  const cols = input.columns;
  const now = input.printedAt ?? new Date();
  const blocks = [
    textBlock(padCenter(input.header ?? BRAND.receiptHeader, cols), "center"),
  ];
  if (input.subtitle) {
    blocks.push(textBlock(padCenter(input.subtitle, cols), "center"));
  }
  blocks.push(textBlock(format(now, "EEE, MMM d yyyy · h:mm a"), "center"));
  blocks.push({ type: "divider" as const });
  for (const item of input.items) {
    const due =
      item.dueAt != null ? ` (due ${format(item.dueAt, "MMM d")})` : "";
    for (const line of checkbox(item.done, item.title + due, cols)) {
      blocks.push(textBlock(line, "normal"));
    }
  }
  if (input.items.length === 0) {
    blocks.push(textBlock("(nothing here)", "normal"));
  }
  blocks.push({ type: "divider" as const });
  blocks.push(textBlock(BRAND.tagline, "center"));
  return finalize({
    blocks,
    columns: cols,
    title: input.subtitle ?? "Todos",
  });
}

function formatInTimeZone(date: Date, timeZone: string): string {
  try {
    return new Intl.DateTimeFormat("en-US", {
      timeZone,
      weekday: "short",
      month: "short",
      day: "numeric",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
    }).format(date);
  } catch {
    return format(date, "EEE, MMM d yyyy · h:mm a");
  }
}

export function formatTodayCombinedReceipt(input: {
  header?: string;
  subtitle?: string;
  /** Who the slip is for, printed at the top. */
  forName?: string;
  columns: number;
  printedAt?: Date;
  timeZone?: string;
  events: { timeLabel: string; title: string; location?: string | null }[];
  todos: { title: string; done: boolean; dueAt?: Date | null }[];
  /** A child's chores for the day, shown after the tasks. */
  chores?: { title: string; points: number; done: boolean }[];
  /** Tasks finished yesterday; a thank-you line is printed at the bottom when above zero. */
  completedYesterday?: number;
  /** The day the slip is about when it is not today, e.g. "Friday, Dec 19" (changes the empty-day wording). */
  dayLabel?: string;
  extras?: {
    weatherLine?: string | null;
    /** Tonight's planned dinner. */
    dinner?: string | null;
    quote?: string | null;
    verse?: { ref: string; text: string } | null;
  };
}): ReceiptBuildResult {
  const cols = input.columns;
  const now = input.printedAt ?? new Date();
  const headerLine = input.timeZone
    ? formatInTimeZone(now, input.timeZone)
    : format(now, "EEE, MMM d yyyy · h:mm a");
  const blocks = [
    textBlock(padCenter(input.header ?? BRAND.receiptHeader, cols), "center"),
  ];
  if (input.subtitle) {
    blocks.push(textBlock(padCenter(input.subtitle, cols), "center"));
  }
  if (input.forName?.trim()) {
    blocks.push(textBlock(padCenter(`For ${input.forName.trim()}`, cols), "bold"));
  }
  blocks.push(textBlock(headerLine, "center"));
  if (input.extras?.weatherLine) {
    blocks.push(textBlock(input.extras.weatherLine.slice(0, cols * 2), "center"));
  }
  if (input.extras?.dinner?.trim()) {
    for (const line of wrapText(`Dinner: ${input.extras.dinner.trim()}`, cols)) {
      blocks.push(textBlock(padCenter(line, cols), "center"));
    }
  }
  if (input.extras?.quote) {
    blocks.push({ type: "divider" as const });
    blocks.push(textBlock(padCenter("Quote", cols), "bold"));
    for (const line of wrapText(`"${input.extras.quote}"`, cols)) {
      blocks.push(textBlock(line, "normal"));
    }
  }
  if (input.extras?.verse) {
    blocks.push({ type: "divider" as const });
    blocks.push(textBlock(padCenter(input.extras.verse.ref, cols), "bold"));
    for (const line of wrapText(input.extras.verse.text, cols)) {
      blocks.push(textBlock(line, "normal"));
    }
  }
  blocks.push({ type: "divider" as const });
  blocks.push(textBlock(padCenter("Calendar", cols), "bold"));
  for (const ev of input.events) {
    const loc = ev.location ? ` @ ${ev.location}` : "";
    const line = `${ev.timeLabel}  ${ev.title}${loc}`.slice(0, cols * 2);
    for (const wrapped of wrapText(line, cols)) {
      blocks.push(textBlock(wrapped, "normal"));
    }
  }
  if (input.events.length === 0) {
    blocks.push(textBlock(input.dayLabel ? "(no events this day)" : "(no events today)", "normal"));
  }
  blocks.push({ type: "divider" as const });
  blocks.push(textBlock(padCenter("Tasks", cols), "bold"));
  for (const item of input.todos) {
    const due =
      item.dueAt != null ? ` (due ${format(item.dueAt, "MMM d")})` : "";
    for (const line of checkbox(item.done, item.title + due, cols)) {
      blocks.push(textBlock(line, "normal"));
    }
  }
  if (input.todos.length === 0) {
    blocks.push(textBlock("(nothing here)", "normal"));
  }
  if (input.chores) {
    blocks.push({ type: "divider" as const });
    blocks.push(textBlock(padCenter("My chores", cols), "bold"));
    if (input.chores.length === 0) blocks.push(textBlock(input.dayLabel ? "(no chores this day)" : "(no chores today)", "normal"));
    for (const chore of input.chores) {
      for (const line of checkbox(chore.done, `${chore.title} (+${chore.points} pts)`, cols)) {
        blocks.push(textBlock(line, "normal"));
      }
    }
  }
  blocks.push({ type: "divider" as const });
  blocks.push(textBlock(BRAND.tagline, "center"));
  const kudos = goodJobLine(input.completedYesterday);
  if (kudos) {
    for (const line of wrapText(kudos, cols)) blocks.push(textBlock(padCenter(line, cols), "bold"));
  }
  return finalize({
    blocks,
    columns: cols,
    title: input.subtitle ?? "Today",
  });
}

export type NoteTemplateId = "love" | "reminder" | "shopping";
export type QuickPrintTemplateId = "love" | "thinking" | "reminder" | "hug";
export type SurpriseTemplateId = "love" | "gift" | "sparkle" | "birthday";

const SURPRISE_LABELS: Record<SurpriseTemplateId, string> = {
  love: "Surprise for you",
  gift: "A little gift",
  sparkle: "Something special",
  birthday: "Celebrate!",
};

/** QR-only slip — no secret body on paper. */
export async function formatSurpriseRevealReceipt(input: {
  template: SurpriseTemplateId;
  /** Who the surprise is for and who sent it, printed at the top. */
  toName?: string | null;
  fromName?: string | null;
  teaser: string;
  qrUrl: string;
  columns: number;
  printedAt?: Date;
}): Promise<ReceiptBuildResult> {
  const cols = input.columns;
  const to = input.toName?.trim();
  const from = input.fromName?.trim();
  const label = to ? `Surprise for ${to}` : (SURPRISE_LABELS[input.template] ?? "Surprise");
  const deco =
    input.template === "love"
      ? "♥ ♥ ♥"
      : input.template === "gift"
        ? "🎁"
        : input.template === "birthday"
          ? "✨ 🎂 ✨"
          : "✦ ✦ ✦";
  const blocks = [
    textBlock(padCenter(BRAND.receiptHeader, cols), "center"),
    textBlock(padCenter(label.slice(0, cols), cols), to ? "bold" : "center"),
    ...(from ? [textBlock(padCenter(`From ${from}`.slice(0, cols), cols), "center")] : []),
    textBlock(padCenter(deco, cols), "bold"),
    { type: "divider" as const },
    textBlock(bigCentered(input.teaser.slice(0, 80), cols), "large"),
    { type: "divider" as const },
  ];

  const qr = await encodeQrWithFallback(input.qrUrl);
  const qrBitonal =
    qr.image ?? qrModulesToBitonal(parseQrMatrix(input.qrUrl), qrModulePx(parseQrMatrix(input.qrUrl).length));
  if (qr.method === "native") {
    blocks.push({
      type: "raw",
      data: qr.buffer,
      previewImage: qrBitonal,
    });
  } else {
    blocks.push(imageBlock(qr.image ?? qrBitonal, "center"));
  }

  blocks.push({ type: "divider" as const });
  blocks.push(textBlock(format(input.printedAt ?? new Date(), "MMM d, yyyy · h:mm a"), "center"));
  const result = finalize({
    blocks,
    columns: cols,
    title: "Surprise",
  });
  result.qrMethod = qr.method;
  return result;
}

const QUICK_PRINT_LABELS: Record<QuickPrintTemplateId, string> = {
  love: "Love Note",
  thinking: "Thinking of You",
  reminder: "Gentle Reminder",
  hug: "Send a Hug",
};

/** Short note for immediate print — not persisted in the app database. */
export function formatQuickPrintReceipt(input: {
  template: QuickPrintTemplateId;
  body: string;
  columns: number;
  subtitle?: string | null;
  photoImage?: BitonalImage | null;
  printedAt?: Date;
}): ReceiptBuildResult {
  const cols = input.columns;
  const templateLabel = QUICK_PRINT_LABELS[input.template];
  const blocks = [
    textBlock(padCenter(BRAND.receiptHeader, cols), "center"),
    textBlock(padCenter(templateLabel, cols), "center"),
    { type: "divider" as const },
  ];
  if (input.subtitle?.trim()) {
    blocks.push(textBlock(bigLeft(input.subtitle.trim().slice(0, 80), cols), "large"));
  }
  if (input.photoImage) {
    blocks.push(imageBlock(input.photoImage, "center"));
    blocks.push({ type: "divider" as const });
  }
  if (input.template === "love" || input.template === "hug") {
    blocks.push(textBlock("♥".repeat(Math.min(3, cols)), "bold"));
  }
  for (const line of wrapText(input.body.trim(), cols)) {
    blocks.push(textBlock(line, "normal"));
  }
  blocks.push({ type: "divider" as const });
  blocks.push(
    textBlock(format(input.printedAt ?? new Date(), "MMM d, yyyy · h:mm a"), "center"),
  );
  return finalize({
    blocks,
    columns: cols,
    title: templateLabel,
  });
}

export async function formatNoteReceipt(input: {
  template: NoteTemplateId;
  title?: string | null;
  body: string;
  columns: number;
  qrPayload?: string | null;
  logoImage?: BitonalImage | null;
  printedAt?: Date;
}): Promise<ReceiptBuildResult> {
  const cols = input.columns;
  const templateLabel =
    input.template === "love"
      ? "Love Note"
      : input.template === "reminder"
        ? "Reminder"
        : "Shopping";

  const blocks: ReceiptDocument["blocks"] = [
    textBlock(padCenter(BRAND.receiptHeader, cols), "center"),
    textBlock(templateLabel, "center"),
    { type: "divider" },
  ];

  if (input.logoImage) {
    blocks.push(imageBlock(input.logoImage, "center"));
  }

  if (input.title) {
    blocks.push(textBlock(input.title.slice(0, Math.min(20, cols)), "large"));
  }
  if (input.template === "love") {
    blocks.push(textBlock("♥".repeat(Math.min(3, cols)), "bold"));
  }
  for (const line of wrapText(input.body, cols)) {
    blocks.push(textBlock(line, "normal"));
  }

  let qrMethod: "native" | "raster" | undefined;
  if (input.qrPayload) {
    blocks.push({ type: "divider" });
    const qr = await encodeQrWithFallback(input.qrPayload);
    qrMethod = qr.method;
    const previewImage =
      qr.image ?? qrModulesToBitonal(parseQrMatrix(input.qrPayload), 4);
    if (qr.method === "native") {
      blocks.push({
        type: "raw",
        data: qr.buffer,
        previewImage,
      });
    } else {
      blocks.push(imageBlock(qr.image!, "center"));
    }
  }

  blocks.push({ type: "divider" });
  blocks.push(
    textBlock(format(input.printedAt ?? new Date(), "MMM d, yyyy"), "center"),
  );

  const result = finalize({
    blocks,
    columns: cols,
    title: templateLabel,
  });
  result.qrMethod = qrMethod;
  return result;
}

export function formatActionItemsReceipt(input: {
  title: string;
  summary: string;
  items: { title: string; dueAt?: Date | null }[];
  columns: number;
  printedAt?: Date;
}): ReceiptBuildResult {
  const cols = input.columns;
  const blocks = [
    textBlock(padCenter(BRAND.receiptHeader, cols), "center"),
    textBlock(padCenter("Action items", cols), "center"),
    textBlock(bigCentered(input.title, cols), "large"),
    { type: "divider" as const },
    ...wrapText(input.summary, cols).map((line) => textBlock(line, "normal")),
    { type: "divider" as const },
  ];
  for (const item of input.items) {
    const due =
      item.dueAt != null ? ` (due ${format(item.dueAt, "EEE MMM d")})` : "";
    for (const line of checkbox(false, item.title + due, cols)) {
      blocks.push(textBlock(line, "normal"));
    }
  }
  if (input.items.length === 0) {
    blocks.push(textBlock("(no items selected)", "normal"));
  }
  blocks.push({ type: "divider" as const });
  blocks.push(
    textBlock(format(input.printedAt ?? new Date(), "MMM d, yyyy · h:mm a"), "center"),
  );
  return finalize({
    blocks,
    columns: cols,
    title: input.title,
  });
}

const MEAL_DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;

export function formatMealWeekReceipt(input: {
  weekStart: string;
  columns: number;
  dinners: Record<(typeof MEAL_DAYS)[number], string>;
  printedAt?: Date;
}): ReceiptBuildResult {
  const cols = input.columns;
  const now = input.printedAt ?? new Date();
  const blocks = [
    textBlock(padCenter(BRAND.receiptHeader, cols), "center"),
    textBlock(padCenter(`Meals · week of ${input.weekStart}`, cols), "center"),
    textBlock(format(now, "EEE, MMM d yyyy"), "center"),
    { type: "divider" as const },
  ];
  for (const day of MEAL_DAYS) {
    const meal = input.dinners[day]?.trim() || "(flex)";
    blocks.push(textBlock(padCenter(day, cols), "bold"));
    for (const line of wrapText(meal, cols)) {
      blocks.push(textBlock(line, "normal"));
    }
  }
  blocks.push({ type: "divider" as const });
  blocks.push(textBlock(BRAND.tagline, "center"));
  return finalize({ blocks, columns: cols, title: "Meal plan" });
}

export function formatChoreSlipReceipt(input: {
  childName: string;
  columns: number;
  chores: { title: string; points: number }[];
  printedAt?: Date;
}): ReceiptBuildResult {
  const cols = input.columns;
  const now = input.printedAt ?? new Date();
  const blocks = [
    textBlock(padCenter(BRAND.receiptHeader, cols), "center"),
    textBlock(padCenter(`${input.childName}'s chores`, cols), "center"),
    textBlock(format(now, "EEE, MMM d yyyy"), "center"),
    { type: "divider" as const },
  ];
  for (const chore of input.chores) {
    for (const line of checkbox(false, `${chore.title} (+${chore.points} pts)`, cols)) {
      blocks.push(textBlock(line, "normal"));
    }
  }
  if (input.chores.length === 0) {
    blocks.push(textBlock("(no chores today)", "normal"));
  }
  blocks.push({ type: "divider" as const });
  blocks.push(textBlock("Scan app to check off", "center"));
  return finalize({
    blocks,
    columns: cols,
    title: `${input.childName} chores`,
  });
}

export function formatTestReceipt(columns: number): ReceiptBuildResult {
  return formatTodoItemReceipt({
    header: BRAND.receiptHeader,
    subtitle: "Test print",
    columns,
    items: [
      { title: "ESC/POS over TCP", done: true },
      { title: "Auto cut at end", done: false },
    ],
  });
}

export interface FamilyDailyPerson {
  name: string;
  todos: { title: string; done: boolean; dueAt?: Date | null }[];
}

export interface FamilyDailyKid {
  name: string;
  chores: { title: string; points: number; done: boolean }[];
}

/**
 * One sheet for the whole household: the family calendar, a section for each person, anything not
 * given to anyone, and each child's chores. Names are listed at the top so it is clear who it is for.
 */
export function formatFamilyDailyReceipt(input: {
  columns: number;
  printedAt?: Date;
  timeZone?: string;
  localDate: string;
  events: { timeLabel: string; title: string; location?: string | null }[];
  people: FamilyDailyPerson[];
  /** Open shared tasks nobody is assigned to. */
  everyone: { title: string; done: boolean; dueAt?: Date | null }[];
  kids: FamilyDailyKid[];
  /** Tasks the household finished yesterday; a thank-you line is printed at the bottom when above zero. */
  completedYesterday?: number;
  extras?: {
    weatherLine?: string | null;
    /** Tonight's planned dinner. */
    dinner?: string | null;
    quote?: string | null;
    verse?: { ref: string; text: string } | null;
  };
}): ReceiptBuildResult {
  const cols = input.columns;
  const now = input.printedAt ?? new Date();
  const headerLine = input.timeZone ? formatInTimeZone(now, input.timeZone) : format(now, "EEE, MMM d yyyy · h:mm a");
  const names = [...input.people.map((p) => p.name), ...input.kids.map((k) => k.name)];

  const blocks: ReceiptBlock[] = [
    textBlock(padCenter(BRAND.receiptHeader, cols), "center"),
    textBlock(padCenter(`Today · ${input.localDate}`, cols), "center"),
  ];
  if (names.length > 0) {
    for (const line of wrapText(`For ${names.join(", ")}`, cols)) {
      blocks.push(textBlock(padCenter(line, cols), "bold"));
    }
  }
  blocks.push(textBlock(headerLine, "center"));
  if (input.extras?.weatherLine) {
    blocks.push(textBlock(input.extras.weatherLine.slice(0, cols * 2), "center"));
  }
  if (input.extras?.dinner?.trim()) {
    for (const line of wrapText(`Dinner: ${input.extras.dinner.trim()}`, cols)) {
      blocks.push(textBlock(padCenter(line, cols), "center"));
    }
  }
  if (input.extras?.quote) {
    blocks.push({ type: "divider" as const });
    for (const line of wrapText(`"${input.extras.quote}"`, cols)) blocks.push(textBlock(line, "normal"));
  }
  if (input.extras?.verse) {
    blocks.push({ type: "divider" as const });
    blocks.push(textBlock(padCenter(input.extras.verse.ref, cols), "bold"));
    for (const line of wrapText(input.extras.verse.text, cols)) blocks.push(textBlock(line, "normal"));
  }

  blocks.push({ type: "divider" as const });
  blocks.push(textBlock(padCenter("Family calendar", cols), "bold"));
  if (input.events.length === 0) blocks.push(textBlock("(no events today)", "normal"));
  for (const ev of input.events) {
    const loc = ev.location ? ` @ ${ev.location}` : "";
    for (const wrapped of wrapText(`${ev.timeLabel}  ${ev.title}${loc}`.slice(0, cols * 2), cols)) {
      blocks.push(textBlock(wrapped, "normal"));
    }
  }

  const taskLines = (items: { title: string; done: boolean; dueAt?: Date | null }[]) => {
    const out: ReceiptBlock[] = [];
    for (const item of items) {
      const due = item.dueAt != null ? ` (due ${format(item.dueAt, "MMM d")})` : "";
      for (const line of checkbox(item.done, item.title + due, cols)) out.push(textBlock(line, "normal"));
    }
    if (items.length === 0) out.push(textBlock("(nothing today)", "normal"));
    return out;
  };

  for (const person of input.people) {
    blocks.push({ type: "divider" as const });
    blocks.push(textBlock(padCenter(person.name.slice(0, cols), cols), "bold"));
    blocks.push(...taskLines(person.todos));
  }
  if (input.everyone.length > 0) {
    blocks.push({ type: "divider" as const });
    blocks.push(textBlock(padCenter("Everyone", cols), "bold"));
    blocks.push(...taskLines(input.everyone));
  }
  for (const kid of input.kids) {
    blocks.push({ type: "divider" as const });
    blocks.push(textBlock(padCenter(`${kid.name}'s chores`.slice(0, cols), cols), "bold"));
    if (kid.chores.length === 0) blocks.push(textBlock("(no chores today)", "normal"));
    for (const chore of kid.chores) {
      for (const line of checkbox(chore.done, `${chore.title} (+${chore.points} pts)`, cols)) {
        blocks.push(textBlock(line, "normal"));
      }
    }
  }

  blocks.push({ type: "divider" as const });
  blocks.push(textBlock(BRAND.tagline, "center"));
  const kudos = goodJobLine(input.completedYesterday);
  if (kudos) {
    for (const line of wrapText(kudos, cols)) blocks.push(textBlock(padCenter(line, cols), "bold"));
  }
  return finalize({ blocks, columns: cols, title: `Daily ${input.localDate}` });
}
