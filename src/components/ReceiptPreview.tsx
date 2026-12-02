"use client";

export interface PreviewLine {
  text: string;
  style: "normal" | "bold" | "large" | "center";
}

export interface PreviewBitmap {
  type: "bitmap";
  widthPx: number;
  heightPx: number;
  pixels: number[][];
}

export type PreviewItem = ({ type?: "text" } & PreviewLine) | PreviewBitmap;

export function ReceiptPreview({
  items,
  lines,
  columns = 48,
  bare = false,
}: {
  items?: PreviewItem[];
  lines?: PreviewLine[];
  columns?: number;
  /** Render as the app's own printed-slip paper (no frame, no caption). */
  bare?: boolean;
}) {
  const rendered: PreviewItem[] =
    items ??
    (lines ?? []).map((l) => ({ ...l, type: "text" as const }));

  if (bare) {
    return (
      <div className="slip text-[13px] leading-relaxed">
        {rendered.map((item, i) =>
          item.type === "bitmap" ? (
            <div key={i} className="my-2 flex justify-center">
              <BitmapBlock bitmap={item} />
            </div>
          ) : (
            <div
              key={i}
              className={[
                "whitespace-pre-wrap break-words",
                item.style === "center" ? "text-center" : "",
                item.style === "bold" ? "font-bold" : "",
                item.style === "large" ? "text-base font-semibold" : "",
              ].join(" ")}
            >
              {item.text || "\u00a0"}
            </div>
          ),
        )}
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-sm">
      <div
        className="receipt-paper rounded-sm border border-stone-300 bg-[#faf8f5] px-3 py-4 font-mono text-[13px] leading-relaxed text-stone-900 shadow-md"
        style={{ maxWidth: `${Math.min(columns * 7.2, 320)}px` }}
      >
        {rendered.map((item, i) =>
          item.type === "bitmap" ? (
            <div key={i} className="my-2 flex justify-center">
              <BitmapBlock bitmap={item} />
            </div>
          ) : (
            <div
              key={i}
              className={[
                "whitespace-pre-wrap break-words",
                item.style === "center" ? "text-center" : "",
                item.style === "bold" ? "font-bold" : "",
                item.style === "large" ? "text-base font-semibold" : "",
              ].join(" ")}
            >
              {item.text}
            </div>
          ),
        )}
      </div>
      <p className="mt-2 text-center text-xs text-stone-500">{columns}-column preview</p>
    </div>
  );
}

function BitmapBlock({ bitmap }: { bitmap: PreviewBitmap }) {
  const scale = Math.min(1, 280 / bitmap.widthPx);
  const w = Math.max(1, Math.round(bitmap.widthPx * scale));
  const h = Math.max(1, Math.round(bitmap.heightPx * scale));
  return (
    <svg
      width={w}
      height={h}
      viewBox={`0 0 ${bitmap.widthPx} ${bitmap.heightPx}`}
      className="border border-stone-200 bg-white"
      shapeRendering="crispEdges"
    >
      {bitmap.pixels.map((row, y) =>
        row.map((px, x) =>
          px ? <rect key={`${y}-${x}`} x={x} y={y} width={1} height={1} fill="#111" /> : null,
        ),
      )}
    </svg>
  );
}