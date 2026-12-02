"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { PhotoPrintEditor, type PhotoPrintParams } from "@/components/PhotoPrintEditor";
import { ReceiptPreview } from "@/components/ReceiptPreview";
import { clientApi, setCsrfToken, type PreviewItemWire } from "@/lib/client-api";

type SurpriseRow = {
  id: string;
  teaser: string;
  openedAt: string | null;
  openCount: number;
  revokedAt: string | null;
  printedAt: string | null;
};

export default function SurprisePage() {
  const [body, setBody] = useState("");
  const [title, setTitle] = useState("");
  const [teaser, setTeaser] = useState("Scan me ❤️");
  const [template, setTemplate] = useState<"love" | "gift" | "sparkle" | "birthday">("love");
  const [accessMode, setAccessMode] = useState<"LINK_ANYONE" | "RECIPIENT_ONLY">("LINK_ANYONE");
  const [recipientId, setRecipientId] = useState("");
  const [partner, setPartner] = useState<{ id: string; name: string } | null>(null);
  const [others, setOthers] = useState<{ id: string; name: string }[]>([]);
  const [unlockAt, setUnlockAt] = useState("");
  const [expiresAt, setExpiresAt] = useState("");
  const [oneTime, setOneTime] = useState(false);
  const [voiceText, setVoiceText] = useState("");
  const [photoParams, setPhotoParams] = useState<PhotoPrintParams | null>(null);
  const [preview, setPreview] = useState<PreviewItemWire[] | null>(null);
  const [columns, setColumns] = useState(48);
  const [msg, setMsg] = useState<string | null>(null);
  const [plainToken, setPlainToken] = useState<string | null>(null);
  const [rows, setRows] = useState<SurpriseRow[]>([]);

  const load = useCallback(async () => {
    const me = await clientApi.me();
    if (me.csrfToken) setCsrfToken(me.csrfToken);
    const d = await clientApi.deliverySettings();
    if (d.partner) setPartner(d.partner);
    const hp = await clientApi.householdPeople();
    const rest = hp.people.filter((p) => p.id !== hp.me);
    setOthers(rest);
    // Pre-select the partner, or the only other person, so most notes need no extra tap.
    setRecipientId((cur) => cur || d.partner?.id || (rest.length === 1 ? rest[0]!.id : ""));
    const list = await clientApi.surpriseNotes();
    setRows(list.notes as SurpriseRow[]);
  }, []);

  useEffect(() => {
    load().catch(() => {
      window.location.href = "/login";
    });
  }, [load]);

  async function previewSlip() {
    const res = await clientApi.printPreview({
      kind: "surprise",
      teaser,
      template,
      surpriseToken: "sur_preview_token",
      ...(recipientId ? { recipientId } : {}),
    });
    setPreview(res.previewItems);
    setColumns(res.columns);
  }

  async function send() {
    if (!body.trim()) return;
    const res = await clientApi.createSurprise({
      title: title || undefined,
      body: body.trim(),
      voiceTranscript: voiceText || undefined,
      ...(photoParams?.imageBase64
        ? {
            imageBase64: photoParams.imageBase64,
            rotation: photoParams.rotation,
            brightness: photoParams.brightness,
            contrast: photoParams.contrast,
            dither: photoParams.dither,
          }
        : {}),
      template,
      teaser,
      accessMode,
      recipientId: recipientId || partner?.id || undefined,
      unlockAt: unlockAt ? new Date(unlockAt).toISOString() : undefined,
      expiresAt: expiresAt ? new Date(expiresAt).toISOString() : undefined,
      oneTimeView: oneTime,
      printNow: true,
    });
    setPlainToken(res.plainToken);
    setMsg(res.surprise.printed ? "Printed QR surprise slip" : "Created (print failed — check printer)");
    await load();
  }

  return (
    <div className="min-h-dvh bg-stone-950 px-4 py-5 pb-24 text-stone-100">
      <Link href="/notes" className="text-sm text-amber-400">
        ← Notes
      </Link>
      <h1 className="mt-2 text-lg font-semibold">Surprise note</h1>
      <p className="text-xs text-stone-500">Printer shows only a QR + teaser — message unlocks on scan.</p>

      <input
        className="mt-4 w-full rounded-lg border border-stone-700 bg-stone-900 px-3 py-2 text-sm"
        placeholder="Title (optional)"
        value={title}
        onChange={(e) => setTitle(e.target.value)}
      />
      <textarea
        className="mt-2 w-full rounded-lg border border-stone-700 bg-stone-900 px-3 py-2 text-sm"
        rows={4}
        placeholder="Your secret message…"
        value={body}
        onChange={(e) => setBody(e.target.value)}
      />
      <textarea
        className="mt-2 w-full rounded-lg border border-stone-700 bg-stone-900 px-3 py-2 text-xs"
        rows={2}
        placeholder="Voice transcript (optional)"
        value={voiceText}
        onChange={(e) => setVoiceText(e.target.value)}
      />

      <PhotoPrintEditor
        mode="note"
        template={template}
        body={body}
        title={title}
        onReady={(params) => setPhotoParams(params)}
      />

      <input
        className="mt-3 w-full rounded-lg border border-stone-700 bg-stone-900 px-3 py-2 text-sm"
        value={teaser}
        onChange={(e) => setTeaser(e.target.value)}
      />

      <div className="mt-3 flex flex-wrap gap-2">
        {(["love", "gift", "sparkle", "birthday"] as const).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setTemplate(t)}
            className={`rounded-lg px-3 py-1 text-xs capitalize ${
              template === t ? "bg-amber-500 text-stone-950" : "bg-stone-800"
            }`}
          >
            {t}
          </button>
        ))}
      </div>

      <label className="mt-3 block text-sm">
        Who is it for?
        <select
          className="mt-1 w-full rounded-lg border border-stone-700 bg-stone-900 px-3 py-2.5 text-[15px]"
          value={recipientId}
          onChange={(e) => setRecipientId(e.target.value)}
        >
          <option value="">Nobody in particular</option>
          {others.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
        <span className="mt-1 block text-xs text-stone-500">Their name and yours are printed at the top of the slip.</span>
      </label>

      <div className="mt-3 flex gap-2 text-xs">
        <button
          type="button"
          onClick={() => setAccessMode("LINK_ANYONE")}
          className={`flex-1 rounded-lg py-2 ${accessMode === "LINK_ANYONE" ? "bg-stone-100 text-stone-900" : "bg-stone-800"}`}
        >
          Anyone with link
        </button>
        <button
          type="button"
          onClick={() => setAccessMode("RECIPIENT_ONLY")}
          className={`flex-1 rounded-lg py-2 ${accessMode === "RECIPIENT_ONLY" ? "bg-stone-100 text-stone-900" : "bg-stone-800"}`}
        >
          Recipient login only
        </button>
      </div>

      {accessMode === "RECIPIENT_ONLY" ? (
        <p className="mt-2 text-xs text-stone-500">Only the person chosen above can open it, after signing in.</p>
      ) : null}

      <label className="mt-3 block text-xs text-stone-500">
        Don&apos;t open until
        <input
          type="datetime-local"
          className="mt-1 w-full rounded-lg border border-stone-700 bg-stone-900 px-3 py-2 text-sm"
          value={unlockAt}
          onChange={(e) => setUnlockAt(e.target.value)}
        />
      </label>
      <label className="mt-2 block text-xs text-stone-500">
        Expires
        <input
          type="datetime-local"
          className="mt-1 w-full rounded-lg border border-stone-700 bg-stone-900 px-3 py-2 text-sm"
          value={expiresAt}
          onChange={(e) => setExpiresAt(e.target.value)}
        />
      </label>
      <label className="mt-2 flex items-center gap-2 text-sm">
        <input type="checkbox" checked={oneTime} onChange={(e) => setOneTime(e.target.checked)} />
        One-time view
      </label>

      <div className="mt-4 flex gap-2">
        <button
          type="button"
          className="flex-1 rounded-xl bg-stone-100 py-3 text-sm font-medium text-stone-900"
          onClick={() => send().catch((e) => setMsg(e.message))}
        >
          Print QR surprise
        </button>
        <button
          type="button"
          className="rounded-xl border border-stone-600 px-4 py-3 text-sm"
          onClick={() => previewSlip().catch((e) => setMsg(e.message))}
        >
          Preview
        </button>
      </div>

      {plainToken ? (
        <p className="mt-2 break-all text-xs text-amber-300">Reveal link (save once): {plainToken}</p>
      ) : null}
      {msg ? <p className="mt-2 text-sm text-amber-300">{msg}</p> : null}
      {preview ? <ReceiptPreview items={preview} columns={columns} /> : null}

      <h2 className="mt-8 text-sm text-stone-400">Your surprises</h2>
      <ul className="mt-2 space-y-2 text-sm">
        {rows.map((r) => (
          <li key={r.id} className="flex items-center justify-between rounded-lg bg-stone-900 px-3 py-2">
            <span>
              {r.teaser}{" "}
              <span className="text-xs text-stone-500">
                {r.revokedAt
                  ? "revoked"
                  : r.openedAt
                    ? `opened (${r.openCount})`
                    : "not opened"}
              </span>
            </span>
            {!r.revokedAt ? (
              <button
                type="button"
                className="text-xs text-rose-400"
                onClick={() =>
                  clientApi.revokeSurprise(r.id).then(load).then(() => setMsg("Revoked"))
                }
              >
                Revoke
              </button>
            ) : null}
          </li>
        ))}
      </ul>
      <Link href="/scheduled" className="mt-4 block text-center text-xs text-amber-400">
        Schedule a surprise →
      </Link>
    </div>
  );
}