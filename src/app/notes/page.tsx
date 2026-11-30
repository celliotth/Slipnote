"use client";

import Link from "next/link";
import { useState } from "react";
import { ReceiptPreview } from "@/components/ReceiptPreview";
import { clientApi, type PreviewLineWire } from "@/lib/client-api";

const templates = [
  { id: "love" as const, label: "Love Note" },
  { id: "reminder" as const, label: "Reminder" },
  { id: "shopping" as const, label: "Shopping list" },
];

export default function NotesPage() {
  const [template, setTemplate] = useState<(typeof templates)[number]["id"]>("love");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [qr, setQr] = useState("");
  const [preview, setPreview] = useState<PreviewLineWire[] | null>(null);
  const [columns, setColumns] = useState(48);
  const [receipt, setReceipt] = useState<unknown>(null);
  const [message, setMessage] = useState<string | null>(null);

  async function onPreview() {
    const res = await clientApi.printPreview({
      kind: "note",
      template,
      title: title || undefined,
      body,
      qrPayload: qr || undefined,
    });
    setPreview(res.preview);
    setColumns(res.columns);
    setReceipt(res.receipt);
  }

  async function onPrint() {
    if (!receipt) await onPreview();
    await clientApi.createNote({
      template,
      title: title || undefined,
      body,
      qrPayload: qr || undefined,
    });
    await clientApi.printEnqueue({
      label: templates.find((t) => t.id === template)?.label ?? "Note",
      receipt: receipt ?? {},
    });
    setMessage("Note saved & queued for print");
  }

  return (
    <div className="min-h-dvh bg-stone-950 px-4 py-5 text-stone-100">
      <div className="mb-4 flex items-center justify-between">
        <Link href="/" className="text-sm text-amber-400">
          ← Home
        </Link>
        <h1 className="text-lg font-semibold">Compose note</h1>
      </div>

      <div className="flex gap-2 overflow-x-auto pb-2">
        {templates.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTemplate(t.id)}
            className={`shrink-0 rounded-full px-4 py-2 text-sm ${
              template === t.id ? "bg-amber-500 text-stone-950" : "bg-stone-800"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="mt-4 space-y-3">
        <input
          className="w-full rounded-lg border border-stone-700 bg-stone-900 px-3 py-3"
          placeholder="Title (optional)"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
        <textarea
          className="min-h-32 w-full rounded-lg border border-stone-700 bg-stone-900 px-3 py-3"
          placeholder="Your message…"
          value={body}
          onChange={(e) => setBody(e.target.value)}
        />
        <input
          className="w-full rounded-lg border border-stone-700 bg-stone-900 px-3 py-3 text-sm"
          placeholder="QR payload (optional URL or text)"
          value={qr}
          onChange={(e) => setQr(e.target.value)}
        />
      </div>

      <div className="mt-4 flex gap-2">
        <button
          type="button"
          onClick={() => onPreview().catch((e) => setMessage(e.message))}
          className="flex-1 rounded-xl border border-stone-600 py-3 text-sm"
        >
          Preview
        </button>
        <button
          type="button"
          onClick={() => onPrint().catch((e) => setMessage(e.message))}
          className="flex-1 rounded-xl bg-amber-500 py-3 text-sm font-medium text-stone-950"
        >
          Print
        </button>
      </div>

      {message ? <p className="mt-3 text-center text-sm text-amber-300">{message}</p> : null}

      {preview ? (
        <div className="mt-6">
          <ReceiptPreview lines={preview} columns={columns} />
        </div>
      ) : null}
    </div>
  );
}