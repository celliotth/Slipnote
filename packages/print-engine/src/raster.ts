import { GS, concat } from "./escpos";

export interface BitonalImage {
  widthPx: number;
  heightPx: number;
  /** Packed MSB-first, row-major; length = bytesPerRow * heightPx */
  data: Uint8Array;
}

export function bytesPerRow(widthPx: number): number {
  return Math.ceil(widthPx / 8);
}

/** Floyd–Steinberg dither to 1-bit from grayscale 0–255, width×height row-major */
export function ditherGrayscaleToBitonal(
  gray: Uint8Array,
  widthPx: number,
  heightPx: number,
): BitonalImage {
  const work = new Float32Array(gray);
  const out = new Uint8Array(bytesPerRow(widthPx) * heightPx);
  for (let y = 0; y < heightPx; y++) {
    for (let x = 0; x < widthPx; x++) {
      const i = y * widthPx + x;
      const old = work[i]!;
      const bit = old < 128 ? 1 : 0;
      const newVal = bit ? 0 : 255;
      work[i] = newVal;
      const err = old - newVal;
      if (x + 1 < widthPx) work[i + 1]! += (err * 7) / 16;
      if (y + 1 < heightPx) {
        if (x > 0) work[i + widthPx - 1]! += (err * 3) / 16;
        work[i + widthPx]! += (err * 5) / 16;
        if (x + 1 < widthPx) work[i + widthPx + 1]! += (err * 1) / 16;
      }
      if (bit) {
        const byteIdx = y * bytesPerRow(widthPx) + (x >> 3);
        const bitIdx = 7 - (x & 7);
        out[byteIdx]! |= 1 << bitIdx;
      }
    }
  }
  return { widthPx, heightPx, data: out };
}

/** QR module grid → centered bitonal image with quiet zone */
export function qrModulesToBitonal(modules: boolean[][], modulePx = 4): BitonalImage {
  const size = modules.length;
  const margin = 4;
  const widthPx = (size + margin * 2) * modulePx;
  const heightPx = widthPx;
  const gray = new Uint8Array(widthPx * heightPx);
  gray.fill(255);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (!modules[y]![x]) continue;
      for (let dy = 0; dy < modulePx; dy++) {
        for (let dx = 0; dx < modulePx; dx++) {
          const px = (y + margin) * modulePx + dy;
          const py = (x + margin) * modulePx + dx;
          gray[py * widthPx + px] = 0;
        }
      }
    }
  }
  return {
    widthPx,
    heightPx,
    data: grayToBitonal(gray, widthPx, heightPx).data,
  };
}

function grayToBitonal(gray: Uint8Array, widthPx: number, heightPx: number): BitonalImage {
  const data = new Uint8Array(bytesPerRow(widthPx) * heightPx);
  for (let y = 0; y < heightPx; y++) {
    for (let x = 0; x < widthPx; x++) {
      if (gray[y * widthPx + x]! < 128) {
        const byteIdx = y * bytesPerRow(widthPx) + (x >> 3);
        data[byteIdx]! |= 1 << (7 - (x & 7));
      }
    }
  }
  return { widthPx, heightPx, data };
}

/** GS v 0 — print raster bit image */
export function encodeRasterBitImage(
  image: BitonalImage,
  mode: 0 | 1 | 2 | 3 = 0,
): Buffer {
  const xBytes = bytesPerRow(image.widthPx);
  const xL = xBytes & 0xff;
  const xH = (xBytes >> 8) & 0xff;
  const yL = image.heightPx & 0xff;
  const yH = (image.heightPx >> 8) & 0xff;
  return Buffer.from([
    GS,
    0x76,
    0x30,
    mode,
    xL,
    xH,
    yL,
    yH,
    ...image.data,
  ]);
}

export function encodeRasterBitImageCommand(buf: Buffer): boolean {
  return (
    buf.length >= 4 &&
    buf[0] === GS &&
    buf[1] === 0x76 &&
    buf[2] === 0x30
  );
}