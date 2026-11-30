import { BRAND } from "@slipnote/config";
import { checkbox, divider, padCenter, wrapText } from "./columns";
import { format } from "date-fns";

export interface ReceiptBuildResult {
  displayLines: string[];
  columns: number;
  title: string;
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
  const displayLines: string[] = [];
  displayLines.push(`\x00CENTER\x00${padCenter(input.header ?? BRAND.receiptHeader, cols)}`);
  if (input.subtitle) {
    displayLines.push(`\x00CENTER\x00${padCenter(input.subtitle, cols)}`);
  }
  displayLines.push(`\x00CENTER\x00${format(now, "EEE, MMM d yyyy · h:mm a")}`);
  displayLines.push(divider(cols));
  for (const item of input.items) {
    const due =
      item.dueAt != null ? ` (due ${format(item.dueAt, "MMM d")})` : "";
    const lines = checkbox(item.done, item.title + due, cols);
    displayLines.push(...lines);
  }
  if (input.items.length === 0) {
    displayLines.push("(nothing here)");
  }
  displayLines.push(divider(cols));
  displayLines.push(`\x00CENTER\x00${BRAND.tagline}`);
  return {
    displayLines,
    columns: cols,
    title: input.subtitle ?? "Todos",
  };
}

export type NoteTemplateId = "love" | "reminder" | "shopping";

export function formatNoteReceipt(input: {
  template: NoteTemplateId;
  title?: string | null;
  body: string;
  columns: number;
  qrPayload?: string | null;
}): ReceiptBuildResult {
  const cols = input.columns;
  const displayLines: string[] = [];
  const templateLabel =
    input.template === "love"
      ? "Love Note"
      : input.template === "reminder"
        ? "Reminder"
        : "Shopping";

  displayLines.push(`\x00CENTER\x00${padCenter(BRAND.receiptHeader, cols)}`);
  displayLines.push(`\x00CENTER\x00${templateLabel}`);
  displayLines.push(divider(cols));
  if (input.title) {
    displayLines.push(`\x00LARGE\x00${input.title.slice(0, Math.min(20, cols))}`);
  }
  if (input.template === "love") {
    displayLines.push(`\x00BOLD\x00${"♥".repeat(Math.min(3, cols))}`);
  }
  for (const line of wrapText(input.body, cols)) {
    displayLines.push(line);
  }
  if (input.qrPayload) {
    displayLines.push(divider(cols));
    displayLines.push(`\x00CENTER\x00[QR: ${input.qrPayload.slice(0, cols - 6)}]`);
  }
  displayLines.push(divider(cols));
  displayLines.push(`\x00CENTER\x00${format(new Date(), "MMM d, yyyy")}`);
  return {
    displayLines,
    columns: cols,
    title: templateLabel,
  };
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