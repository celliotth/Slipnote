"use client";

import { useState } from "react";
import { clientApi } from "@/lib/client-api";

type PreviewKind =
  | { kind: "item"; itemId: string; label: string }
  | { kind: "list"; listId: string; label: string }
  | { kind: "today"; label?: string }
  | { kind: "note-reprint"; noteId: string; label: string };

export function QuickPrintButton({
  preview,
  source,
  className = "",
  compact,
}: {
  preview: PreviewKind;
  source?: {
    sourceItemId?: string;
    sourceListId?: string;
    sourceNoteId?: string;
  };
  className?: string;
  compact?: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  async function print() {
    setBusy(true);
    setMsg(null);
    try {
      const label =
        preview.kind === "today"
          ? "Today slip"
          : preview.label;
      const res = await clientApi.printPreview(
        preview.kind === "today" ? { kind: "today" } : preview,
      );
      await clientApi.printEnqueue({
        label,
        receipt: res.receipt,
        ...source,
        ...(preview.kind === "item" ? { sourceItemId: preview.itemId } : {}),
        ...(preview.kind === "list" ? { sourceListId: preview.listId } : {}),
        ...(preview.kind === "note-reprint" ? { sourceNoteId: preview.noteId } : {}),
      });
      setMsg("Queued");
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <span className={`inline-flex flex-col items-end gap-0.5 ${className}`}>
      <button
        type="button"
        disabled={busy}
        onClick={() => print().catch(() => undefined)}
        className={`shrink-0 rounded-lg border border-stone-700 bg-stone-900 text-amber-400 hover:bg-stone-800 disabled:opacity-50 ${
          compact ? "px-2 py-1 text-xs" : "px-3 py-1.5 text-sm"
        }`}
        aria-label="Print slip"
      >
        {busy ? "…" : "Print"}
      </button>
      {msg ? <span className="text-[10px] text-stone-500">{msg}</span> : null}
    </span>
  );
}