import { bytesPerRow, type BitonalImage } from "./raster";

export type DitherAlgorithm = "floyd-steinberg" | "atkinson";

function setBit(out: Uint8Array, widthPx: number, x: number, y: number) {
  const byteIdx = y * bytesPerRow(widthPx) + (x >> 3);
  out[byteIdx]! |= 1 << (7 - (x & 7));
}

export function ditherGrayscale(
  gray: Uint8Array,
  widthPx: number,
  heightPx: number,
  algorithm: DitherAlgorithm = "floyd-steinberg",
): BitonalImage {
  const work = new Float32Array(gray);
  const out = new Uint8Array(bytesPerRow(widthPx) * heightPx);

  const diffuse = (i: number, err: number, x: number, y: number) => {
    if (algorithm === "atkinson") {
      const spread = err / 8;
      const neighbors: [number, number][] = [
        [1, 0],
        [2, 0],
        [-1, 1],
        [0, 1],
        [1, 1],
        [0, 2],
      ];
      for (const [dx, dy] of neighbors) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || nx >= widthPx || ny < 0 || ny >= heightPx) continue;
        work[ny * widthPx + nx]! += spread;
      }
    } else {
      if (x + 1 < widthPx) work[i + 1]! += (err * 7) / 16;
      if (y + 1 < heightPx) {
        if (x > 0) work[i + widthPx - 1]! += (err * 3) / 16;
        work[i + widthPx]! += (err * 5) / 16;
        if (x + 1 < widthPx) work[i + widthPx + 1]! += (err * 1) / 16;
      }
    }
  };

  for (let y = 0; y < heightPx; y++) {
    for (let x = 0; x < widthPx; x++) {
      const i = y * widthPx + x;
      const old = work[i]!;
      const bit = old < 128 ? 1 : 0;
      const newVal = bit ? 0 : 255;
      work[i] = newVal;
      diffuse(i, old - newVal, x, y);
      if (bit) setBit(out, widthPx, x, y);
    }
  }
  return { widthPx, heightPx, data: out };
}

/** @deprecated use ditherGrayscale */
export function ditherGrayscaleFloydSteinberg(
  gray: Uint8Array,
  widthPx: number,
  heightPx: number,
): BitonalImage {
  return ditherGrayscale(gray, widthPx, heightPx, "floyd-steinberg");
}