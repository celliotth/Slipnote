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

export function text(line: string): Buffer {
  return Buffer.from(line + "\n", "utf8");
}

export function feed(lines = 1): Buffer {
  return Buffer.from([ESC, 0x64, Math.min(lines, 255)]);
}

export function cut(partial = false): Buffer {
  return Buffer.from([GS, 0x56, partial ? 1 : 0]);
}

export function concat(...parts: Buffer[]): Buffer {
  return Buffer.concat(parts);
}

export function encodeReceipt(lines: string[], options?: { cut?: boolean }): Buffer {
  const chunks: Buffer[] = [init(), align("left")];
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
  chunks.push(feed(3));
  if (options?.cut !== false) {
    chunks.push(cut(false));
  }
  return concat(...chunks);
}