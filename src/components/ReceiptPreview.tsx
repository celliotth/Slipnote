"use client";

export interface PreviewLine {
  text: string;
  style: "normal" | "bold" | "large" | "center";
}

export function ReceiptPreview({
  lines,
  columns = 48,
}: {
  lines: PreviewLine[];
  columns?: number;
}) {
  return (
    <div className="mx-auto w-full max-w-sm">
      <div
        className="receipt-paper rounded-sm border border-stone-300 bg-[#faf8f5] px-3 py-4 font-mono text-[13px] leading-relaxed text-stone-900 shadow-md"
        style={{ maxWidth: `${Math.min(columns * 7.2, 320)}px` }}
      >
        {lines.map((line, i) => (
          <div
            key={i}
            className={[
              "whitespace-pre-wrap break-words",
              line.style === "center" ? "text-center" : "",
              line.style === "bold" ? "font-bold" : "",
              line.style === "large" ? "text-base font-semibold" : "",
            ].join(" ")}
          >
            {line.text}
          </div>
        ))}
      </div>
      <p className="mt-2 text-center text-xs text-stone-500">{columns}-column preview</p>
    </div>
  );
}