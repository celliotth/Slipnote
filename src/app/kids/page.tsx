"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { clientApi, setCsrfToken } from "@/lib/client-api";

type ChildWire = {
  id: string;
  name: string;
  points: number;
  streak: number;
  hasPin: boolean;
  chores: { id: string; title: string; points: number }[];
};

export default function KidsPage() {
  const [children, setChildren] = useState<ChildWire[]>([]);
  const [childName, setChildName] = useState("");
  const [childPin, setChildPin] = useState("");
  const [selectedChild, setSelectedChild] = useState("");
  const [choreTitle, setChoreTitle] = useState("");
  const [completePin, setCompletePin] = useState("");
  const [msg, setMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    const me = await clientApi.me();
    if (me.csrfToken) setCsrfToken(me.csrfToken);
    const data = await clientApi.kidsChildren();
    setChildren(data.children);
    if (data.children[0] && !selectedChild) setSelectedChild(data.children[0].id);
  }, [selectedChild]);

  useEffect(() => {
    load().catch(() => {
      window.location.href = "/login";
    });
  }, [load]);

  async function addChild() {
    if (!childName.trim()) return;
    await clientApi.createChild({
      name: childName.trim(),
      pin: childPin.trim() || undefined,
    });
    setChildName("");
    setChildPin("");
    setMsg("Child added");
    await load();
  }

  async function addChore() {
    if (!selectedChild || !choreTitle.trim()) return;
    await clientApi.createChore({
      childId: selectedChild,
      title: choreTitle.trim(),
    });
    setChoreTitle("");
    setMsg("Chore assigned");
    await load();
  }

  async function printSlip(childId: string) {
    await clientApi.printChildChores(childId);
    setMsg("Chore slip queued");
  }

  async function completeChore(choreId: string, needsPin: boolean) {
    await clientApi.completeChore(choreId, needsPin ? completePin : undefined);
    setMsg("Chore completed!");
    await load();
  }

  return (
    <div className="min-h-dvh bg-stone-950 px-4 py-5 pb-24 text-stone-100">
      <Link href="/" className="text-sm text-amber-400">
        ← Home
      </Link>
      <h1 className="mt-3 text-xl font-semibold">Kids & chores</h1>
      <p className="mt-1 text-sm text-stone-400">Manage profiles and print chore slips. Kids enter a PIN to check off.</p>
      {msg && <p className="mt-2 text-sm text-emerald-400">{msg}</p>}

      <section className="mt-6 space-y-2 rounded-xl border border-stone-800 bg-stone-900 p-4">
        <h2 className="text-sm text-stone-400">Add child</h2>
        <input
          className="w-full rounded-lg border border-stone-700 bg-stone-950 px-3 py-2 text-sm"
          placeholder="Name"
          value={childName}
          onChange={(e) => setChildName(e.target.value)}
        />
        <input
          className="w-full rounded-lg border border-stone-700 bg-stone-950 px-3 py-2 text-sm"
          placeholder="Optional PIN (4+ digits)"
          value={childPin}
          onChange={(e) => setChildPin(e.target.value)}
        />
        <button
          type="button"
          className="w-full rounded-lg bg-amber-600 py-2 text-sm font-medium"
          onClick={() => addChild().catch((e) => setMsg(String(e)))}
        >
          Save child
        </button>
      </section>

      <section className="mt-6 space-y-2 rounded-xl border border-stone-800 bg-stone-900 p-4">
        <h2 className="text-sm text-stone-400">Assign chore</h2>
        <select
          className="w-full rounded-lg border border-stone-700 bg-stone-950 px-3 py-2 text-sm"
          value={selectedChild}
          onChange={(e) => setSelectedChild(e.target.value)}
        >
          {children.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <input
          className="w-full rounded-lg border border-stone-700 bg-stone-950 px-3 py-2 text-sm"
          placeholder="Chore title"
          value={choreTitle}
          onChange={(e) => setChoreTitle(e.target.value)}
        />
        <button
          type="button"
          className="w-full rounded-lg border border-amber-600 py-2 text-sm"
          onClick={() => addChore().catch((e) => setMsg(String(e)))}
        >
          Add chore
        </button>
      </section>

      {children.map((child) => (
        <section
          key={child.id}
          className="mt-6 rounded-xl border border-stone-800 bg-stone-900 p-4"
        >
          <div className="flex items-center justify-between">
            <h2 className="font-medium">{child.name}</h2>
            <span className="text-xs text-stone-400">
              {child.points} pts · streak {child.streak}
            </span>
          </div>
          <button
            type="button"
            className="mt-2 text-sm text-amber-400"
            onClick={() => printSlip(child.id).catch((e) => setMsg(String(e)))}
          >
            Print chore slip
          </button>
          <ul className="mt-3 space-y-2">
            {child.chores.map((ch) => (
              <li key={ch.id} className="flex items-center justify-between text-sm">
                <span>
                  {ch.title} <span className="text-stone-500">+{ch.points}</span>
                </span>
                <button
                  type="button"
                  className="rounded bg-stone-800 px-2 py-1 text-xs"
                  onClick={() => completeChore(ch.id, child.hasPin).catch((e) => setMsg(String(e)))}
                >
                  Done
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}

      {children.some((c) => c.hasPin) && (
        <section className="mt-6 rounded-xl border border-stone-800 bg-stone-900 p-4">
          <h2 className="text-sm text-stone-400">PIN for check-off</h2>
          <input
            className="mt-2 w-full rounded-lg border border-stone-700 bg-stone-950 px-3 py-2 text-sm"
            placeholder="Enter child PIN"
            value={completePin}
            onChange={(e) => setCompletePin(e.target.value)}
          />
        </section>
      )}
    </div>
  );
}