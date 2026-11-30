"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ReceiptPreview } from "@/components/ReceiptPreview";
import { PhotoPrintEditor, type PhotoPrintParams } from "@/components/PhotoPrintEditor";
import { QUICK_PRINT_TEMPLATES, type QuickPrintTemplateId } from "@/config/quick-print";
import { clientApi, setCsrfToken, type PreviewItemWire } from "@/lib/client-api";

export default function QuickPrintPage() {
  const [template, setTemplate] = useState<QuickPrintTemplateId>("thinking");
  const [body, setBody] = useState(QUICK_PRINT_TEMPLATES[1]!.defaultBody);
  const [preview, setPreview] = useState<PreviewItemWire[] | null>(null);
  const [columns, setColumns] = useState(48);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [photoReceipt, setPhotoReceipt] = useState<unknown>(null);

  useEffect(() => {
    clientApi
      .me()
      .then((me) => {
        if (me.csrfToken) setCsrfToken(me.csrfToken);
      })
      .catch(() => {
        window.location.href = "/login";
      });
  }, []);

  function pickTemplate(id: QuickPrintTemplateId) {
    setTemplate(id);
    const row = QUICK_PRINT_TEMPLATES.find((t) => t.id === id);
    if (row?.defaultBody && !body.trim()) setBody(row.defaultBody);
  }

  async function onPreview() {
    const res = await clientApi.quickPrint({
      template,
      body,
      enqueue: false,
    });
    setPreview(res.previewItems ?? null);
    if (res.columns) setColumns(res.columns);
  }

  async function onPrint() {
    setBusy(true);
    setMsg(null);
    try {
      if (photoReceipt) {
        await clientApi.quickPrint({
          template,
          body,
          enqueue: true,
          receipt: photoReceipt as never,
        });
      } else {
        await clientApi.quickPrint({ template, body, enqueue: true });
      }
      setMsg("Sent to printer — not saved to feed");
      setBody("");
      setPreview(null);
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Print failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-dvh bg-stone-950 px-4 py-5 pb-24 text-stone-100">
      <Link href="/" className="text-sm text-amber-400">
        ← Home
      </Link>
      <h1 className="mt-2 text-xl font-semibold">Quick print</h1>
      <p className="text-xs text-stone-500">
        Prints immediately. Nothing is saved to notes, todos, or the feed.
      </p>

      <div className="mt-4 flex flex-wrap gap-2">
        {QUICK_PRINT_TEMPLATES.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => pickTemplate(t.id)}
            className={`rounded-full px-3 py-1.5 text-sm ${
              template === t.id ? "bg-amber-500 text-stone-950" : "bg-stone-800"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <textarea
        className="mt-4 min-h-32 w-full rounded-2xl border border-stone-700 bg-stone-900 p-4 text-base"
        placeholder="thinking of you 💛"
        value={body}
        onChange={(e) => setBody(e.target.value)}
        maxLength={1200}
      />

      <div className="mt-4 grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => onPreview().catch((e) => setMsg(e.message))}
          className="rounded-xl border border-stone-600 py-3 text-sm"
        >
          Preview
        </button>
        <button
          type="button"
          disabled={busy || !body.trim()}
          onClick={() => onPrint()}
          className="rounded-xl bg-amber-500 py-3 text-sm font-semibold text-stone-950 disabled:opacity-40"
        >
          {busy ? "Printing…" : "Print now"}
        </button>
      </div>

      {msg ? <p className="mt-3 text-center text-sm text-amber-300">{msg}</p> : null}

      <PhotoPrintEditor
        mode="quick"
        template={template}
        body={body}
        onReady={(_p: PhotoPrintParams | null, receipt: unknown) => setPhotoReceipt(receipt)}
      />

      {preview ? (
        <div className="mt-6">
          <ReceiptPreview items={preview} columns={columns} />
        </div>
      ) : null}
    </div>
  );
}