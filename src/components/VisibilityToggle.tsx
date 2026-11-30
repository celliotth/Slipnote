"use client";

export type VisibilityChoice = "shared" | "private";

export function VisibilityToggle({
  value,
  onChange,
  compact,
}: {
  value: VisibilityChoice;
  onChange: (v: VisibilityChoice) => void;
  compact?: boolean;
}) {
  return (
    <div className={compact ? "" : "mt-3"}>
      {!compact ? (
        <p className="mb-2 text-xs text-stone-400">Who can see this?</p>
      ) : null}
      <div className="flex gap-2">
        {(
          [
            { id: "shared" as const, label: "Shared", hint: "Household feed" },
            { id: "private" as const, label: "Private", hint: "Only you" },
          ] as const
        ).map((opt) => (
          <button
            key={opt.id}
            type="button"
            onClick={() => onChange(opt.id)}
            className={`flex-1 rounded-xl py-2 text-sm ${
              value === opt.id
                ? opt.id === "private"
                  ? "bg-stone-200 text-stone-900"
                  : "bg-amber-500 text-stone-950"
                : "bg-stone-800 text-stone-300"
            }`}
          >
            {opt.id === "private" ? "🔒 " : ""}
            {opt.label}
            {!compact ? (
              <span className="mt-0.5 block text-[10px] opacity-70">{opt.hint}</span>
            ) : null}
          </button>
        ))}
      </div>
    </div>
  );
}