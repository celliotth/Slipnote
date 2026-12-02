import { init, align, bold, doubleSize, text, feed, cut, concat, encodeReceipt, codePage, CODE_PAGE_WPC1252, FEED_BEFORE_CUT } from "./escpos";
import type { BitonalImage } from "./raster";
import { encodeRasterBitImage } from "./raster";

export type TextStyle = "normal" | "bold" | "large" | "center";

export type ReceiptBlock =
  | { type: "text"; content: string; style: TextStyle }
  | { type: "image"; image: BitonalImage; align?: "center" | "left" }
  | { type: "divider"; char?: string }
  | { type: "raw"; data: Buffer; previewImage?: BitonalImage };

export interface ReceiptDocument {
  blocks: ReceiptBlock[];
  columns: number;
  title: string;
}

export function textBlock(content: string, style: TextStyle = "normal"): ReceiptBlock {
  return { type: "text", content, style };
}

export function imageBlock(image: BitonalImage, align: "center" | "left" = "center"): ReceiptBlock {
  return { type: "image", image, align };
}

function encodeTextBlock(block: Extract<ReceiptBlock, { type: "text" }>): Buffer[] {
  const chunks: Buffer[] = [];
  const lines = block.content.split("\n");
  if (block.style === "center") {
    chunks.push(align("center"));
    for (const line of lines) chunks.push(text(line));
    chunks.push(align("left"));
    return chunks;
  }
  if (block.style === "bold") {
    chunks.push(bold(true));
    for (const line of lines) chunks.push(text(line));
    chunks.push(bold(false));
    return chunks;
  }
  if (block.style === "large") {
    chunks.push(doubleSize(true));
    for (const line of lines) chunks.push(text(line));
    chunks.push(doubleSize(false));
    return chunks;
  }
  for (const line of lines) chunks.push(text(line));
  return chunks;
}

export function encodeReceiptDocument(doc: ReceiptDocument, options?: { cut?: boolean }): Buffer {
  const chunks: Buffer[] = [init(), codePage(CODE_PAGE_WPC1252), align("left")];
  for (const block of doc.blocks) {
    if (block.type === "text") {
      chunks.push(...encodeTextBlock(block));
    } else if (block.type === "image") {
      chunks.push(align(block.align ?? "center"));
      chunks.push(encodeRasterBitImage(block.image));
      chunks.push(align("left"));
    } else if (block.type === "divider") {
      const ch = block.char ?? "-";
      chunks.push(text(ch.repeat(doc.columns)));
    } else if (block.type === "raw") {
      chunks.push(align("center"));
      chunks.push(block.data);
      chunks.push(align("left"));
    }
  }
  chunks.push(feed(FEED_BEFORE_CUT));
  if (options?.cut !== false) chunks.push(cut(true));
  return concat(...chunks);
}

/** Legacy displayLines → document (text only) */
export function documentFromDisplayLines(
  displayLines: string[],
  columns: number,
  title: string,
): ReceiptDocument {
  const blocks: ReceiptBlock[] = [];
  for (const raw of displayLines) {
    if (raw.startsWith("\x00CENTER\x00")) {
      blocks.push(textBlock(raw.replace("\x00CENTER\x00", ""), "center"));
    } else if (raw.startsWith("\x00BOLD\x00")) {
      blocks.push(textBlock(raw.replace("\x00BOLD\x00", ""), "bold"));
    } else if (raw.startsWith("\x00LARGE\x00")) {
      blocks.push(textBlock(raw.replace("\x00LARGE\x00", ""), "large"));
    } else {
      blocks.push(textBlock(raw, "normal"));
    }
  }
  return { blocks, columns, title };
}

export function documentToLegacyLines(doc: ReceiptDocument): string[] {
  return doc.blocks
    .filter((b): b is Extract<ReceiptBlock, { type: "text" }> => b.type === "text")
    .map((b) => {
      const p =
        b.style === "center"
          ? "\x00CENTER\x00"
          : b.style === "bold"
            ? "\x00BOLD\x00"
            : b.style === "large"
              ? "\x00LARGE\x00"
              : "";
      return `${p}${b.content}`;
    });
}

/** @deprecated use encodeReceiptDocument */
export function encodeReceiptFromLines(lines: string[], options?: { cut?: boolean }): Buffer {
  return encodeReceipt(lines, options);
}