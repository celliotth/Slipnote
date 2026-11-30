"use client";

import { useEffect, useState } from "react";
import { clientApi } from "@/lib/client-api";
import type { PhotoPrintParams } from "./PhotoPrintEditor";

export function SendToPartner({
  body,
  title,
  template,
  photo,
}: {
  body: string;
  title?: string;
  template: "love" | "reminder" | "shopping";
  photo?: PhotoPrintParams | null;
}) {
  const [partner, setPartner] = useState<{ id: string; name: string } | null>(null);
  const [override, setOverride] = useState<"" | "FORCE_PRINT" | "PHONE_ONLY">("");
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => {
    clientApi
      .deliverySettings()
      .then((d) => setPartner(d.partner))
      .catch(() => undefined);
  }, []);

  async function send() {
    if (!partner || !body.trim()) return;
    setMsg(null);
    try {
      const res = await clientApi.sendNoteToPartner({
        recipientId: partner.id,
        title,
        body,
        template,
        deliveryOverride: override || undefined,
        photo: photo
          ? {
              imageBase64: photo.imageBase64,
              rotation: photo.rotation,
              brightness: photo.brightness,
              contrast: photo.contrast,
              dither: photo.dither,
            }
          : undefined,
      });
      setMsg(
        res.printed
          ? `Sent — printing for ${partner.name} + notification`
          : `Sent to ${partner.name}'s phone`,
      );
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Send failed");
    }
  }

  if (!partner) return null;

  return (
    <div className="mt-6 rounded-2xl border border-amber-500/30 bg-stone-900/40 p-4">
      <h3 className="text-sm font-medium text-amber-300">Send to {partner.name}</h3>
      <p className="mt-1 text-xs text-stone-500">
        Not saved to the household feed. Uses your partner&apos;s delivery mode (Auto / Print / Phone).
      </p>
      <select
        className="mt-3 w-full rounded-lg border border-stone-700 bg-stone-900 px-2 py-2 text-sm"
        value={override}
        onChange={(e) => setOverride(e.target.value as typeof override)}
      >
        <option value="">Partner&apos;s default</option>
        <option value="FORCE_PRINT">Force print</option>
        <option value="PHONE_ONLY">Phone only</option>
      </select>
      <button
        type="button"
        disabled={!body.trim()}
        onClick={() => send()}
        className="mt-3 w-full rounded-xl bg-amber-500 py-3 text-sm font-semibold text-stone-950 disabled:opacity-40"
      >
        Send note
      </button>
      {msg ? <p className="mt-2 text-center text-xs text-amber-300">{msg}</p> : null}
    </div>
  );
}