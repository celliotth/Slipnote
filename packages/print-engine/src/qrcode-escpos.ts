import QRCode from "qrcode";
import { GS, concat, align } from "./escpos";
import { type BitonalImage, encodeRasterBitImage, qrModulesToBitonal } from "./raster";

const GS_K = Buffer.from([GS, 0x28, 0x6b]);

/**
 * Epson ESC/POS QR: model 2, module size, error level M, then store and print.
 * Many printers (including cheap 80 mm ones) ignore these commands, so slips use the raster path
 * unless SLIPNOTE_QR_MODE=native is set.
 */
export function encodeQrNative(payload: string, moduleSize = 6): Buffer {
  const data = Buffer.from(payload, "utf8");
  const storeLen = data.length + 3;
  const pL = storeLen & 0xff;
  const pH = (storeLen >> 8) & 0xff;
  const model = Buffer.concat([GS_K, Buffer.from([0x04, 0x00, 0x31, 0x41, 0x32, 0x00])]);
  const size = Buffer.concat([GS_K, Buffer.from([0x03, 0x00, 0x31, 0x43, Math.min(16, Math.max(1, moduleSize))])]);
  const level = Buffer.concat([GS_K, Buffer.from([0x03, 0x00, 0x31, 0x45, 0x31])]);
  const store = Buffer.concat([
    GS_K,
    Buffer.from([pL, pH, 0x31, 0x50, 0x30]),
    data,
  ]);
  const print = Buffer.concat([GS_K, Buffer.from([0x03, 0x00, 0x31, 0x51, 0x30])]);
  return concat(model, size, level, store, print);
}

export type QrMode = "raster" | "native";

/** "raster" (a picture, works on every printer) unless SLIPNOTE_QR_MODE=native. */
export function qrMode(): QrMode {
  return typeof process !== "undefined" && process.env.SLIPNOTE_QR_MODE === "native" ? "native" : "raster";
}

/** Pixels per QR dot so the code is about 320 dots wide (~40 mm on an 80 mm printer): easy to scan. */
export function qrModulePx(matrixSize: number): number {
  return Math.min(10, Math.max(4, Math.floor(320 / (matrixSize + 8))));
}

export function parseQrMatrix(payload: string): boolean[][] {
  const qr = QRCode.create(payload, { errorCorrectionLevel: "M" });
  const size = qr.modules.size;
  const rows: boolean[][] = [];
  for (let y = 0; y < size; y++) {
    const row: boolean[] = [];
    for (let x = 0; x < size; x++) {
      row.push(qr.modules.get(x, y) === 1);
    }
    rows.push(row);
  }
  return rows;
}

export async function encodeQrWithFallback(
  payload: string,
  maxNativeBytes = 512,
): Promise<{ buffer: Buffer; method: "native" | "raster"; image?: BitonalImage }> {
  const bytes = Buffer.byteLength(payload, "utf8");
  if (qrMode() === "native" && bytes <= maxNativeBytes) {
    try {
      return { buffer: encodeQrNative(payload), method: "native" };
    } catch {
      /* fall through */
    }
  }
  const modules = parseQrMatrix(payload);
  const image = qrModulesToBitonal(modules, qrModulePx(modules.length));
  const raster = concat(align("center"), encodeRasterBitImage(image), align("left"));
  return { buffer: raster, method: "raster", image };
}

export function gsQrStoreStartsWith(buf: Buffer): boolean {
  for (let i = 0; i < buf.length - 6; i++) {
    if (buf[i] === 0x1d && buf[i + 1] === 0x28 && buf[i + 2] === 0x6b) {
      if (buf[i + 5] === 0x31 && buf[i + 6] === 0x50) return true;
    }
  }
  return false;
}