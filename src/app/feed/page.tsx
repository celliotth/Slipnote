"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { clientApi, setCsrfToken, type NoteFeedWire } from "@/lib/client-api";

export default function FeedPage() {
  const [notes, setNotes] = useState<NoteFeedWire[]>([]);
  const [query, setQuery] = useState("");
  const [msg, setMsg] = useState<string | null>(null);

  const load = useCallback(async (q?: string) => {
    const { notes: data } = await clientApi.notesFeed(q);
    setNotes(data);
  }, []);

  useEffect(() => {
    clientApi
      .me()
      .then((me) => {
        if (me.csrfToken) setCsrfToken(me.csrfToken);
        return load();
      })
      .catch(() => {
        window.location.href = "/login";
      });
  }, [load]);

  async function reprint(noteId: string, title: string | null) {
    setMsg(null);
    try {
      const res = await clientApi.printPreview({ kind: "note-reprint", noteId });
      await clientApi.printEnqueue({
        label: title ?? "Note",
        receipt: res.receipt,
        sourceNoteId: noteId,
      });
      setMsg("Sent to printer");
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Print failed");
    }
  }

  return (
    <div className="min-h-dvh bg-stone-950 px-4 py-5 pb-20 text-stone-100">
      <header className="mb-4 flex items-center justify-between">
        <Link href="/" className="text-sm text-amber-400">
          ← Home
        </Link>
        <h1 className="text-lg font-semibold">Household feed</h1>
        <Link href="/notes" className="text-sm text-stone-400">
          Compose
        </Link>
      </header>
      <input
        className="mb-4 w-full rounded-lg border border-stone-700 bg-stone-900 px-3 py-2 text-sm"
        placeholder="Search notes…"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") load(query).catch(() => undefined);
        }}
      />
      {msg ? <p className="mb-2 text-center text-sm text-amber-300">{msg}</p> : null}
      <ul className="space-y-3">
        {notes.map((n) => (
          <li key={n.id} className="rounded-2xl border border-stone-800 bg-stone-900/50 p-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="font-medium">
                  {n.visibility === "PRIVATE" ? "🔒 " : ""}
                  {n.title ?? n.template}
                </p>
                <p className="text-xs text-stone-500">
                  {n.author.name} ·{" "}
                  {new Date(n.createdAt).toLocaleString(undefined, {
                    dateStyle: "medium",
                    timeStyle: "short",
                  })}
                </p>
              </div>
              <button
                type="button"
                className="shrink-0 text-xs text-amber-400"
                onClick={() => reprint(n.id, n.title)}
              >
                Reprint
              </button>
            </div>
            <p className="mt-2 line-clamp-4 whitespace-pre-wrap text-sm text-stone-300">{n.body}</p>
          </li>
        ))}
      </ul>
      {notes.length === 0 ? (
        <p className="mt-8 text-center text-sm text-stone-500">No notes yet.</p>
      ) : null}
    </div>
  );
}