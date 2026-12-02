/** Minimal ESC/POS encoder — portable, no native deps (for desktop / Pi / Docker). */

export const ESC = 0x1b;
export const GS = 0x1d;
export const LF = 0x0a;

export function init(): Buffer {
  return Buffer.from([ESC, 0x40]);
}

export function align(mode: "left" | "center" | "right"): Buffer {
  const n = mode === "left" ? 0 : mode === "center" ? 1 : 2;
  return Buffer.from([ESC, 0x61, n]);
}

export function bold(on: boolean): Buffer {
  return Buffer.from([ESC, 0x45, on ? 1 : 0]);
}

export function doubleSize(on: boolean): Buffer {
  const v = on ? 0x11 : 0x00;
  return Buffer.from([GS, 0x21, v]);
}

/** ESC t n — choose the printer's character table. 16 = WPC1252 (Western European, Windows-1252). */
export const CODE_PAGE_WPC1252 = 16;
export function codePage(n: number): Buffer {
  return Buffer.from([ESC, 0x74, n]);
}

// Windows-1252 bytes for characters that are not plain ASCII or Latin-1 (0xA0-0xFF map to themselves).
const CP1252_EXTRA: Record<string, number> = {
  "€": 0x80, "‚": 0x82, "ƒ": 0x83, "„": 0x84, "…": 0x85, "†": 0x86, "‡": 0x87, "ˆ": 0x88,
  "‰": 0x89, "Š": 0x8a, "‹": 0x8b, "Œ": 0x8c, "Ž": 0x8e, "‘": 0x91, "’": 0x92, "“": 0x93,
  "”": 0x94, "•": 0x95, "–": 0x96, "—": 0x97, "˜": 0x98, "™": 0x99, "š": 0x9a, "›": 0x9b,
  "œ": 0x9c, "ž": 0x9e, "Ÿ": 0x9f,
};

/** Characters the printer has no glyph for, replaced with a printable stand-in. */
const FALLBACK: Record<string, string> = {
  "♥": "*", "♡": "*", "✦": "*", "✧": "*", "★": "*", "☆": "*", "─": "-", "━": "-", "│": "|",
  "→": ">", "←": "<", "✓": "x", "✔": "x", "☐": "[ ]", "☑": "[x]",
};

/** Encode text for the printer in Windows-1252; unsupported symbols are folded to ASCII or dropped. */
export function encodePrinterText(input: string): Buffer {
  const out: number[] = [];
  for (const ch of input) {
    const cp = ch.codePointAt(0)!;
    if (cp === 0x0a || (cp >= 0x20 && cp < 0x7f)) out.push(cp);
    else if (cp >= 0xa0 && cp <= 0xff) out.push(cp);
    else if (CP1252_EXTRA[ch] !== undefined) out.push(CP1252_EXTRA[ch]);
    else if (FALLBACK[ch] !== undefined) for (const c of FALLBACK[ch]) out.push(c.charCodeAt(0));
    else if (cp === 0xfe0f || cp === 0x200d || cp === 0x200b || cp < 0x20 || cp > 0xffff || (cp >= 0x2600 && cp <= 0x27bf)) {
      // emoji, variation selectors, joiners and control characters: print nothing
    } else out.push(0x3f); // "?"
  }
  return Buffer.from(out);
}

export function text(line: string): Buffer {
  return Buffer.concat([encodePrinterText(line), Buffer.from([LF])]);
}

export function feed(lines = 1): Buffer {
  return Buffer.from([ESC, 0x64, Math.min(lines, 255)]);
}

/**
 * Lines fed after the last line before the cut. The cutter sits about an inch below the print
 * head (the same gap that leaves a blank inch at the top of each slip), so the feed must cover
 * that gap PLUS the blank margin wanted under the last line. A line is about 1/6 inch, so 12 lines
 * is roughly 2 inches: an inch to reach the blade and an inch of margin. Change it with
 * SLIPNOTE_FEED_LINES (0-60) if the bottom margin is too small or too large.
 */
export const DEFAULT_FEED_BEFORE_CUT = 12;
export function feedBeforeCut(): number {
  const raw = typeof process !== "undefined" ? process.env.SLIPNOTE_FEED_LINES : undefined;
  const n = raw === undefined || raw.trim() === "" ? NaN : Number(raw);
  return Number.isFinite(n) && n >= 0 && n <= 60 ? Math.round(n) : DEFAULT_FEED_BEFORE_CUT;
}

/** GS V 1 = partial cut: leaves a small tab so the slip stays attached until torn off. */
export function cut(partial = false): Buffer {
  return Buffer.from([GS, 0x56, partial ? 1 : 0]);
}

export function concat(...parts: Buffer[]): Buffer {
  return Buffer.concat(parts);
}

export function encodeReceipt(lines: string[], options?: { cut?: boolean }): Buffer {
  const chunks: Buffer[] = [init(), codePage(CODE_PAGE_WPC1252), align("left")];
  for (const line of lines) {
    if (line.startsWith("\x00CENTER\x00")) {
      chunks.push(align("center"));
      chunks.push(text(line.replace("\x00CENTER\x00", "")));
      chunks.push(align("left"));
    } else if (line.startsWith("\x00BOLD\x00")) {
      chunks.push(bold(true));
      chunks.push(text(line.replace("\x00BOLD\x00", "")));
      chunks.push(bold(false));
    } else if (line.startsWith("\x00LARGE\x00")) {
      chunks.push(doubleSize(true));
      chunks.push(text(line.replace("\x00LARGE\x00", "")));
      chunks.push(doubleSize(false));
    } else {
      chunks.push(text(line));
    }
  }
  chunks.push(feed(feedBeforeCut()));
  if (options?.cut !== false) {
    chunks.push(cut(true));
  }
  return concat(...chunks);
}