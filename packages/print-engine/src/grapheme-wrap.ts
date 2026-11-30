/** Grapheme-aware line wrap so emoji and combined marks are not split. */
export function wrapTextGraphemes(text: string, columns: number): string[] {
  const normalized = text.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const paragraphs = normalized.split("\n");
  const lines: string[] = [];

  const segment = (chunk: string): string[] => {
    if (chunk.length === 0) return [""];
    const graphemes: string[] =
      typeof Intl !== "undefined" && "Segmenter" in Intl
        ? Array.from(
            new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(chunk),
            (s) => s.segment,
          )
        : Array.from(chunk);
    const out: string[] = [];
    let current = "";
    for (const g of graphemes) {
      if (g === "\n") continue;
      if (current.length + g.length > columns) {
        if (current) out.push(current);
        current = g.length > columns ? g.slice(0, columns) : g;
      } else {
        current += g;
      }
    }
    if (current) out.push(current);
    return out.length ? out : [""];
  };

  for (const para of paragraphs) {
    const trimmed = para.trimEnd();
    if (!trimmed) {
      lines.push("");
      continue;
    }
    const words = trimmed.split(/(\s+)/).filter((w) => w.length > 0);
    let buffer = "";
    for (const w of words) {
      if (/^\s+$/.test(w)) {
        if (buffer && buffer.length + w.length <= columns) buffer += w;
        continue;
      }
      const candidate = buffer ? buffer + w : w;
      if (candidate.length <= columns) {
        buffer = candidate;
        continue;
      }
      if (buffer) lines.push(buffer.trimEnd());
      if (w.length > columns) {
        lines.push(...segment(w));
        buffer = "";
      } else {
        buffer = w;
      }
    }
    if (buffer) lines.push(buffer.trimEnd());
  }
  return lines.length ? lines : [""];
}