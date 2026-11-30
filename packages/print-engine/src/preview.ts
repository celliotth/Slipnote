import { encodeReceipt } from "./escpos";
import type { ReceiptBuildResult } from "./templates";

export interface PreviewLine {
  text: string;
  style: "normal" | "bold" | "large" | "center";
}

export function receiptToPreviewLines(result: ReceiptBuildResult): PreviewLine[] {
  const lines: PreviewLine[] = [];
  for (const raw of result.displayLines) {
    if (raw.startsWith("\x00CENTER\x00")) {
      lines.push({
        text: raw.replace("\x00CENTER\x00", ""),
        style: "center",
      });
    } else if (raw.startsWith("\x00BOLD\x00")) {
      lines.push({
        text: raw.replace("\x00BOLD\x00", ""),
        style: "bold",
      });
    } else if (raw.startsWith("\x00LARGE\x00")) {
      lines.push({
        text: raw.replace("\x00LARGE\x00", ""),
        style: "large",
      });
    } else {
      lines.push({ text: raw, style: "normal" });
    }
  }
  lines.push({ text: "── cut ──", style: "center" });
  return lines;
}

export function receiptToEscPos(result: ReceiptBuildResult): Buffer {
  return encodeReceipt(result.displayLines, { cut: true });
}

export function escPosHasCutCommand(buf: Buffer): boolean {
  for (let i = 0; i < buf.length - 2; i++) {
    if (buf[i] === 0x1d && buf[i + 1] === 0x56) return true;
  }
  return false;
}