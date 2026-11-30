import { wrapTextGraphemes } from "./grapheme-wrap";

export function wrapText(text: string, columns: number): string[] {
  return wrapTextGraphemes(text, columns);
}

export function padCenter(text: string, columns: number): string {
  const t = text.slice(0, columns);
  if (t.length >= columns) return t;
  const pad = columns - t.length;
  const left = Math.floor(pad / 2);
  return " ".repeat(left) + t + " ".repeat(pad - left);
}

export function checkbox(done: boolean, title: string, columns: number): string[] {
  const prefix = done ? "[x] " : "[ ] ";
  const avail = Math.max(1, columns - prefix.length);
  const wrapped = wrapText(title, avail);
  return wrapped.map((line, i) => (i === 0 ? prefix + line : "    " + line));
}

export function divider(columns: number, char = "-"): string {
  return char.repeat(columns);
}