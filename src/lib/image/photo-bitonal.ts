import sharp from "sharp";
import {
  ditherGrayscale,
  type BitonalImage,
  type DitherAlgorithm,
} from "@slipnote/print-engine";

export const MAX_PHOTO_BYTES = 2_500_000;

export interface PhotoProcessOptions {
  maxWidthPx: number;
  rotation?: 0 | 90 | 180 | 270;
  crop?: { left: number; top: number; width: number; height: number };
  brightness?: number;
  contrast?: number;
  dither?: DitherAlgorithm;
}

export function parsePhotoBase64(base64: string): Buffer {
  const raw = base64.replace(/^data:image\/\w+;base64,/, "");
  const buf = Buffer.from(raw, "base64");
  if (buf.length > MAX_PHOTO_BYTES) {
    throw new Error("Image too large (max 2.5MB)");
  }
  return buf;
}

export async function photoBufferToBitonal(
  input: Buffer,
  options: PhotoProcessOptions,
): Promise<BitonalImage> {
  let pipe = sharp(input, { failOn: "none" }).rotate().withMetadata({ exif: {} });

  if (options.crop && options.crop.width > 0 && options.crop.height > 0) {
    pipe = pipe.extract({
      left: Math.max(0, Math.floor(options.crop.left)),
      top: Math.max(0, Math.floor(options.crop.top)),
      width: Math.floor(options.crop.width),
      height: Math.floor(options.crop.height),
    });
  }

  if (options.rotation) {
    pipe = pipe.rotate(options.rotation);
  }

  const bright = options.brightness ?? 1;
  const cont = options.contrast ?? 1;
  pipe = pipe
    .grayscale()
    .linear(cont, 128 * (1 - cont))
    .modulate({ brightness: bright })
    .resize({ width: options.maxWidthPx, withoutEnlargement: true });

  const { data, info } = await pipe.raw().toBuffer({ resolveWithObject: true });
  return ditherGrayscale(
    new Uint8Array(data),
    info.width,
    info.height,
    options.dither ?? "floyd-steinberg",
  );
}

export async function photoBase64ToBitonal(
  base64: string,
  options: PhotoProcessOptions,
): Promise<BitonalImage> {
  const buf = parsePhotoBase64(base64);
  return photoBufferToBitonal(buf, options);
}