"use client";

import { useRef, useState } from "react";
import { ReceiptPreview } from "@/components/ReceiptPreview";
import { clientApi, type PreviewItemWire } from "@/lib/client-api";

export type PhotoPrintParams = {
  imageBase64: string;
  rotation: 0 | 90 | 180 | 270;
  brightness: number;
  contrast: number;
  dither: "floyd-steinberg" | "atkinson";
};

export function PhotoPrintEditor({
  mode,
  template,
  body,
  title,
  onReady,
}: {
  mode: "note" | "quick";
  template: string;
  body?: string;
  title?: string;
  onReady?: (params: PhotoPrintParams | null, receipt: unknown) => void;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [image, setImage] = useState<string | null>(null);
  const [rotation, setRotation] = useState<0 | 90 | 180 | 270>(0);
  const [brightness, setBrightness] = useState(1);
  const [contrast, setContrast] = useState(1);
  const [dither, setDither] = useState<"floyd-steinberg" | "atkinson">("floyd-steinberg");
  const [preview, setPreview] = useState<PreviewItemWire[] | null>(null);
  const [columns, setColumns] = useState(48);
  const [receipt, setReceipt] = useState<unknown>(null);
  const [msg, setMsg] = useState<string | null>(null);

  function onFile(file: File | null) {
    if (!file) return;
    if (file.size > 2_500_000) {
      setMsg("Max 2.5MB");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setImage(reader.result as string);
      onReady?.(null, null);
    };
    reader.readAsDataURL(file);
  }

  async function refreshPreview() {
    if (!image) return;
    setMsg(null);
    try {
      const res = await clientApi.photoPrintPreview({
        imageBase64: image,
        rotation,
        brightness,
        contrast,
        dither,
        mode,
        template,
        body,
        title,
      });
      setPreview(res.previewItems ?? null);
      setColumns(res.columns);
      setReceipt(res.receipt);
      onReady?.(
        { imageBase64: image, rotation, brightness, contrast, dither },
        res.receipt,
      );
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Preview failed");
    }
  }

  function rotate() {
    setRotation((r) => ((r + 90) % 360) as 0 | 90 | 180 | 270);
  }

  return (
    <div className="mt-4 rounded-2xl border border-stone-800 p-3">
      <div className="flex items-center justify-between">
        <h3 className="text-sm text-stone-300">Photo for slip</h3>
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          capture="environment"
          className="hidden"
          onChange={(e) => onFile(e.target.files?.[0] ?? null)}
        />
        <button
          type="button"
          className="text-xs text-amber-400"
          onClick={() => fileRef.current?.click()}
        >
          {image ? "Change photo" : "Add / take photo"}
        </button>
      </div>
      {image ? (
        <>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={image} alt="" className="mt-2 max-h-40 w-full rounded-lg object-contain" />
          <PhotoControls
            rotation={rotation}
            onRotate={rotate}
            brightness={brightness}
            contrast={contrast}
            dither={dither}
            onBrightness={setBrightness}
            onContrast={setContrast}
            onDither={setDither}
            onPreview={() => refreshPreview().catch(() => undefined)}
          />
          {msg ? <p className="text-xs text-rose-400">{msg}</p> : null}
          {preview ? <ReceiptPreview items={preview} columns={columns} /> : null}
        </>
      ) : null}
    </div>
  );
}

function PhotoControls({
  rotation,
  onRotate,
  brightness,
  contrast,
  dither,
  onBrightness,
  onContrast,
  onDither,
  onPreview,
}: {
  rotation: number;
  onRotate: () => void;
  brightness: number;
  contrast: number;
  dither: "floyd-steinberg" | "atkinson";
  onBrightness: (n: number) => void;
  onContrast: (n: number) => void;
  onDither: (d: "floyd-steinberg" | "atkinson") => void;
  onPreview: () => void;
}) {
  return (
    <div className="mt-2 space-y-2 text-xs">
      <button type="button" onClick={onRotate} className="rounded bg-stone-800 px-2 py-1">
        Rotate ({rotation}°)
      </button>
      <label className="block">
        Brightness
        <input
          type="range"
          min={0.5}
          max={1.8}
          step={0.05}
          value={brightness}
          onChange={(e) => onBrightness(Number(e.target.value))}
          className="w-full"
        />
      </label>
      <label className="block">
        Contrast
        <input
          type="range"
          min={0.5}
          max={1.8}
          step={0.05}
          value={contrast}
          onChange={(e) => onContrast(Number(e.target.value))}
          className="w-full"
        />
      </label>
      <select
        value={dither}
        onChange={(e) => onDither(e.target.value as "floyd-steinberg" | "atkinson")}
        className="w-full rounded border border-stone-700 bg-stone-900 px-2 py-1"
      >
        <option value="floyd-steinberg">Floyd–Steinberg</option>
        <option value="atkinson">Atkinson</option>
      </select>
      <button
        type="button"
        onClick={onPreview}
        className="w-full rounded-lg border border-amber-500/50 py-2 text-sm"
      >
        Update photo preview
      </button>
    </div>
  );
}