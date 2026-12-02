"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { PhotoPrintEditor, type PhotoPrintParams } from "@/components/PhotoPrintEditor";
import { ReceiptPreview } from "@/components/ReceiptPreview";
import { SendToPartner } from "@/components/SendToPartner";
import { VisibilityToggle, type VisibilityChoice } from "@/components/VisibilityToggle";
import { clientApi, setCsrfToken, type PreviewItemWire } from "@/lib/client-api";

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
  const [logoData, setLogoData] = useState<string | null>(null);
  const [photoParams, setPhotoParams] = useState<PhotoPrintParams | null>(null);
  const [preview, setPreview] = useState<PreviewItemWire[] | null>(null);
  const [columns, setColumns] = useState(48);
  const [receipt, setReceipt] = useState<unknown>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [visibility, setVisibility] = useState<VisibilityChoice>("shared");
  useEffect(() => {
    clientApi
      .me()
      .then((me) => {
        if (me.csrfToken) setCsrfToken(me.csrfToken);
        setVisibility(me.user.defaultNoteVisibility);
      })
      .catch(() => undefined);
  }, []);

  async function onPreview() {
    const res = await clientApi.printPreview({
      kind: "note",
      template,
      title: title || undefined,
      body,
      qrPayload: qr || undefined,
      logoBase64: logoData ?? undefined,
    });
    setPreview(res.previewItems);
    setColumns(res.columns);
    setReceipt(res.receipt);
  }

  async function onPrint() {
    if (!receipt) await onPreview();
    const { note } = await clientApi.createNote({
      template,
      title: title || undefined,
      body,
      qrPayload: qr || undefined,
      visibility,
    });
    await clientApi.printEnqueue({
      label: templates.find((t) => t.id === template)?.label ?? "Note",
      receipt: receipt ?? {},
      sourceNoteId: note.id,
    });
    setMessage("Note saved & queued for print");
  }

  return (
    <div className="min-h-dvh bg-stone-950 px-4 py-5 text-stone-100">
      <div className="mb-4 flex items-center justify-between">
      <div className="flex items-center justify-between gap-2">
        <div className="flex gap-3">
          <Link href="/surprise" className="text-sm text-amber-400">
            Surprise →
          </Link>
          <Link href="/scheduled" className="text-sm text-stone-400">
            Schedule →
          </Link>
        </div>
      </div>
        <div className="flex items-center gap-3">
          <h1 className="text-lg font-semibold">Compose note</h1>
          <Link href="/feed" className="text-xs text-amber-400">
            Household feed →
          </Link>
        </div>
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
        <VisibilityToggle value={visibility} onChange={setVisibility} />
        <PhotoPrintEditor
          mode="note"
          template={template}
          body={body}
          title={title}
          onReady={(params, receipt) => {
            setPhotoParams(params);
            if (receipt) {
              setReceipt(receipt);
              clientApi
                .photoPrintPreview({
                  imageBase64: params!.imageBase64,
                  rotation: params!.rotation,
                  brightness: params!.brightness,
                  contrast: params!.contrast,
                  dither: params!.dither,
                  mode: "note",
                  template,
                  body,
                  title,
                })
                .then((r) => setPreview(r.previewItems))
                .catch(() => undefined);
            }
            setLogoData(params?.imageBase64 ?? null);
          }}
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
      <button
        type="button"
        disabled={!body.trim()}
        onClick={() => {
          // Hand the note to the voice screen, which turns it into to-dos you can check and assign.
          try {
            sessionStorage.setItem("slipnote.draft", [title.trim(), body.trim()].filter(Boolean).join(". "));
          } catch {
            /* storage unavailable */
          }
          window.location.href = "/voice";
        }}
        className="mt-2 w-full rounded-xl border border-amber-500/60 py-3 text-sm text-amber-400 disabled:opacity-40"
      >
        Turn into to-dos
      </button>

      {message ? <p className="mt-3 text-center text-sm text-amber-300">{message}</p> : null}

      <SendToPartner body={body} title={title} template={template} photo={photoParams} />

      {preview ? (
        <div className="mt-6">
          <ReceiptPreview items={preview} columns={columns} />
        </div>
      ) : null}
    </div>
  );
}