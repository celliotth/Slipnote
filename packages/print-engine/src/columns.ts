export function wrapText(text: string, columns: number): string[] {
  const words = text.replace(/\s+/g, " ").trim().split(" ");
  if (!words[0]) return [""];
  const lines: string[] = [];
  let current = words[0]!;
  for (let i = 1; i < words.length; i++) {
    const w = words[i]!;
    if (current.length + 1 + w.length <= columns) {
      current += " " + w;
    } else {
      lines.push(current);
      current = w;
    }
  }
  lines.push(current);
  return lines;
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