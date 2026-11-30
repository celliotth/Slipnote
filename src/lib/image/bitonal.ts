import sharp from "sharp";
import { ditherGrayscaleToBitonal, type BitonalImage } from "@slipnote/print-engine";

/** Resize and dither an uploaded logo for 80/58mm printers (max ~384px wide). */
export async function logoBase64ToBitonal(
  base64: string,
  maxWidthPx: number,
): Promise<BitonalImage> {
  const buf = Buffer.from(base64.replace(/^data:image\/\w+;base64,/, ""), "base64");
  const { data, info } = await sharp(buf)
    .grayscale()
    .resize({ width: maxWidthPx, withoutEnlargement: true })
    .raw()
    .toBuffer({ resolveWithObject: true });
  return ditherGrayscaleToBitonal(new Uint8Array(data), info.width, info.height);
}