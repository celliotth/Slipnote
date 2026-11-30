import { encodeReceiptDocument } from "./receipt-blocks";
import type { ReceiptBuildResult } from "./templates";
import type { ReceiptBlock } from "./receipt-blocks";
import { bytesPerRow } from "./raster";

export interface PreviewLine {
  text: string;
  style: "normal" | "bold" | "large" | "center";
}

export interface PreviewBitmap {
  type: "bitmap";
  widthPx: number;
  heightPx: number;
  /** CSS-ready: each row is array of 0|1 pixels */
  pixels: number[][];
}

export type PreviewItem = ({ type: "text" } & PreviewLine) | PreviewBitmap;

export function receiptToPreviewItems(result: ReceiptBuildResult): PreviewItem[] {
  const items: PreviewItem[] = [];
  for (const block of result.document.blocks) {
    items.push(...blockToPreview(block));
  }
  items.push({ text: "── cut ──", style: "center", type: "text" });
  return items;
}

export function receiptToPreviewLines(result: ReceiptBuildResult): PreviewLine[] {
  return receiptToPreviewItems(result)
    .filter((i): i is PreviewItem & { type: "text" } => i.type === "text")
    .map(({ text, style }) => ({ text, style }));
}

function blockToPreview(block: ReceiptBlock): PreviewItem[] {
  if (block.type === "text") {
    return [{ type: "text", text: block.content, style: block.style }];
  }
  if (block.type === "divider") {
    return [{ type: "text", text: "────────────────", style: "center" }];
  }
  if (block.type === "raw" && block.previewImage) {
    return blockToPreview({ type: "image", image: block.previewImage, align: "center" });
  }
  if (block.type === "image") {
    const { image } = block;
    const bpr = bytesPerRow(image.widthPx);
    const pixels: number[][] = [];
    for (let y = 0; y < image.heightPx; y++) {
      const row: number[] = [];
      for (let x = 0; x < image.widthPx; x++) {
        const byteIdx = y * bpr + (x >> 3);
        const bit = (image.data[byteIdx]! >> (7 - (x & 7))) & 1;
        row.push(bit);
      }
      pixels.push(row);
    }
    return [
      {
        type: "bitmap",
        widthPx: image.widthPx,
        heightPx: image.heightPx,
        pixels,
      },
    ];
  }
  return [];
}

export function receiptToEscPos(result: ReceiptBuildResult): Buffer {
  return encodeReceiptDocument(result.document, { cut: true });
}

export function escPosHasCutCommand(buf: Buffer): boolean {
  for (let i = 0; i < buf.length - 2; i++) {
    if (buf[i] === 0x1d && buf[i + 1] === 0x56) return true;
  }
  return false;
}