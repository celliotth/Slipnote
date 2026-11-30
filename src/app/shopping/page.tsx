"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { ReceiptPreview } from "@/components/ReceiptPreview";
import { SHOPPING_AISLE_ORDER } from "@/lib/shopping/aisle";
import { clientApi, setCsrfToken, type PreviewItemWire } from "@/lib/client-api";

type AisleGroup = {
  aisle: string;
  items: { id: string; title: string; shoppingAisle: string; status: string }[];
};

export default function ShoppingPage() {
  const [aisles, setAisles] = useState<AisleGroup[]>([]);
  const [newTitle, setNewTitle] = useState("");
  const [newAisle, setNewAisle] = useState<string>("");
  const [msg, setMsg] = useState<string | null>(null);
  const [voiceText, setVoiceText] = useState("");
  const [preview, setPreview] = useState<PreviewItemWire[] | null>(null);
  const [previewCols, setPreviewCols] = useState(48);
  const [pendingReceipt, setPendingReceipt] = useState<unknown>(null);

  const load = useCallback(async () => {
    const me = await clientApi.me();
    if (me.csrfToken) setCsrfToken(me.csrfToken);
    const data = await clientApi.shopping();
    setAisles(data.aisles);
  }, []);

  useEffect(() => {
    load().catch(() => {
      window.location.href = "/login";
    });
  }, [load]);

  async function addItem() {
    if (!newTitle.trim()) return;
    await clientApi.addShoppingItem({
      title: newTitle.trim(),
      shoppingAisle: newAisle || undefined,
    });
    setNewTitle("");
    setMsg("Added");
    await load();
  }

  async function checkOff(id: string) {
    await clientApi.patchItem(id, { status: "DONE" });
    await load();
  }

  async function addVoice() {
    if (!voiceText.trim()) return;
    const res = await clientApi.shoppingVoiceAdd(voiceText.trim());
    setMsg(`Added ${res.items.length} item(s)`);
    setVoiceText("");
    await load();
  }

  async function previewSlip() {
    const res = await clientApi.printPreview({ kind: "shopping" });
    setPreview(res.previewItems);
    setPreviewCols(res.columns);
    setPendingReceipt(res.receipt);
  }

  async function printSlip() {
    if (!pendingReceipt) {
      await previewSlip();
      return;
    }
    await clientApi.printEnqueue({ label: "Shopping list", receipt: pendingReceipt });
    setMsg("Sent to printer");
  }

  return (
    <div className="min-h-dvh bg-stone-950 px-4 py-5 pb-24 text-stone-100">
      <Link href="/" className="text-sm text-amber-400">
        ← Home
      </Link>
      <h1 className="mt-2 text-lg font-semibold">Shopping</h1>
      <p className="text-xs text-stone-500">Store slip grouped by aisle · check off as you go</p>

      <div className="mt-4 flex gap-2">
        <input
          className="min-w-0 flex-1 rounded-lg border border-stone-700 bg-stone-900 px-3 py-2 text-sm"
          placeholder="Add item…"
          value={newTitle}
          onChange={(e) => setNewTitle(e.target.value)}
        />
        <select
          className="max-w-[8.5rem] rounded-lg border border-stone-700 bg-stone-900 px-2 py-2 text-xs"
          value={newAisle}
          onChange={(e) => setNewAisle(e.target.value)}
        >
          <option value="">Auto aisle</option>
          {SHOPPING_AISLE_ORDER.map((a) => (
            <option key={a} value={a}>
              {a}
            </option>
          ))}
        </select>
        <button
          type="button"
          className="rounded-xl bg-amber-500 px-3 text-sm font-medium text-stone-950"
          onClick={() => addItem().catch((e) => setMsg(e.message))}
        >
          Add
        </button>
      </div>

      <section className="mt-4 rounded-2xl border border-stone-800 p-3">
        <h2 className="text-sm text-stone-300">Voice add</h2>
        <textarea
          className="mt-2 w-full rounded-lg border border-stone-700 bg-stone-900 px-3 py-2 text-sm"
          rows={2}
          placeholder='e.g. "milk, eggs and bananas"'
          value={voiceText}
          onChange={(e) => setVoiceText(e.target.value)}
        />
        <div className="mt-2 flex gap-2">
          <Link
            href="/voice?mode=shopping"
            className="flex-1 rounded-xl border border-stone-600 py-2 text-center text-xs"
          >
            Open mic
          </Link>
          <button
            type="button"
            className="flex-1 rounded-xl border border-amber-500/50 py-2 text-xs"
            onClick={() => addVoice().catch((e) => setMsg(e.message))}
          >
            Parse text
          </button>
        </div>
      </section>

      <div className="mt-4 flex gap-2">
        <button
          type="button"
          className="flex-1 rounded-xl bg-stone-100 py-3 text-sm font-medium text-stone-900"
          onClick={() => printSlip().catch((e) => setMsg(e.message))}
        >
          Print store slip
        </button>
        <button
          type="button"
          className="rounded-xl border border-stone-600 px-4 py-3 text-sm"
          onClick={() => previewSlip().catch((e) => setMsg(e.message))}
        >
          Preview
        </button>
      </div>

      {msg ? <p className="mt-2 text-sm text-amber-300">{msg}</p> : null}

      {preview ? (
        <div className="mt-4">
          <ReceiptPreview items={preview} columns={previewCols} />
        </div>
      ) : null}

      <h2 className="mt-6 text-sm font-medium text-stone-400">By aisle</h2>
      <div className="mt-2 space-y-4">
        {aisles.length === 0 ? (
          <p className="text-sm text-stone-600">List is empty — add something above.</p>
        ) : null}
        {aisles.map((group) => (
          <div key={group.aisle}>
            <h3 className="text-xs font-semibold uppercase tracking-wide text-amber-500/90">
              {group.aisle}
            </h3>
            <ul className="mt-1 space-y-1">
              {group.items.map((item) => (
                <li key={item.id} className="flex items-center gap-2 rounded-lg bg-stone-900 px-3 py-2">
                  <input
                    type="checkbox"
                    checked={false}
                    onChange={() => checkOff(item.id).catch((e) => setMsg(e.message))}
                    aria-label={`Got ${item.title}`}
                  />
                  <span className="text-sm">{item.title}</span>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </div>
  );
}