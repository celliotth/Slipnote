"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { clientApi, setCsrfToken } from "@/lib/client-api";

type ScheduleRow = {
  id: string;
  title: string | null;
  body: string;
  recurrence: string;
  triggerTime: string;
  scheduledAt: string | null;
  yearlyMonth: number | null;
  yearlyDay: number | null;
  doPrint: boolean;
  doPush: boolean;
  enabled: boolean;
};

export default function ScheduledPage() {
  const [rows, setRows] = useState<ScheduleRow[]>([]);
  const [body, setBody] = useState("");
  const [title, setTitle] = useState("");
  const [recurrence, setRecurrence] = useState<"ONCE" | "YEARLY">("ONCE");
  const [scheduledAt, setScheduledAt] = useState("");
  const [month, setMonth] = useState(1);
  const [day, setDay] = useState(1);
  const [triggerTime, setTriggerTime] = useState("09:00");
  const [doPrint, setDoPrint] = useState(true);
  const [doPush, setDoPush] = useState(false);
  const [asSurprise, setAsSurprise] = useState(false);
  const [surpriseTeaser, setSurpriseTeaser] = useState("Scan me ❤️");
  const [msg, setMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    const me = await clientApi.me();
    if (me.csrfToken) setCsrfToken(me.csrfToken);
    const res = await clientApi.scheduledNotes();
    setRows(res.notes as ScheduleRow[]);
  }, []);

  useEffect(() => {
    load().catch(() => {
      window.location.href = "/login";
    });
  }, [load]);

  async function create() {
    if (!body.trim()) return;
    await clientApi.createScheduledNote({
      title: title || undefined,
      body: body.trim(),
      recurrence,
      scheduledAt: recurrence === "ONCE" ? new Date(scheduledAt).toISOString() : undefined,
      yearlyMonth: recurrence === "YEARLY" ? month : undefined,
      yearlyDay: recurrence === "YEARLY" ? day : undefined,
      triggerTime,
      doPrint,
      doPush,
      surprise: asSurprise,
      surpriseTeaser: asSurprise ? surpriseTeaser : undefined,
      surpriseTemplate: asSurprise ? "love" : undefined,
    });
    setBody("");
    setTitle("");
    setMsg("Scheduled");
    await load();
  }

  return (
    <div className="min-h-dvh bg-stone-950 px-4 py-5 pb-24 text-stone-100">
      <Link href="/notes" className="text-sm text-amber-400">
        ← Notes
      </Link>
      <h1 className="mt-2 text-lg font-semibold">Scheduled notes</h1>
      <p className="text-xs text-stone-500">Worker fires print and/or push; yearly dates dedupe per year.</p>

      <div className="mt-4 space-y-2 rounded-2xl border border-stone-800 p-3">
        <input
          className="w-full rounded-lg border border-stone-700 bg-stone-900 px-3 py-2 text-sm"
          placeholder="Title (optional)"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
        <textarea
          className="w-full rounded-lg border border-stone-700 bg-stone-900 px-3 py-2 text-sm"
          rows={3}
          placeholder="Note body"
          value={body}
          onChange={(e) => setBody(e.target.value)}
        />
        <div className="flex gap-2">
          {(["ONCE", "YEARLY"] as const).map((r) => (
            <button
              key={r}
              type="button"
              className={`flex-1 rounded-lg py-2 text-xs ${recurrence === r ? "bg-amber-500 text-stone-950" : "bg-stone-800"}`}
              onClick={() => setRecurrence(r)}
            >
              {r === "ONCE" ? "One time" : "Yearly (birthday)"}
            </button>
          ))}
        </div>
        {recurrence === "ONCE" ? (
          <input
            type="datetime-local"
            className="w-full rounded-lg border border-stone-700 bg-stone-900 px-3 py-2 text-sm"
            value={scheduledAt}
            onChange={(e) => setScheduledAt(e.target.value)}
          />
        ) : (
          <div className="flex gap-2">
            <input
              type="number"
              min={1}
              max={12}
              className="w-20 rounded-lg border border-stone-700 bg-stone-900 px-2 py-2 text-sm"
              value={month}
              onChange={(e) => setMonth(Number(e.target.value))}
            />
            <input
              type="number"
              min={1}
              max={31}
              className="w-20 rounded-lg border border-stone-700 bg-stone-900 px-2 py-2 text-sm"
              value={day}
              onChange={(e) => setDay(Number(e.target.value))}
            />
            <input
              className="flex-1 rounded-lg border border-stone-700 bg-stone-900 px-3 py-2 text-sm"
              value={triggerTime}
              onChange={(e) => setTriggerTime(e.target.value)}
              placeholder="HH:mm"
            />
          </div>
        )}
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={doPrint} onChange={(e) => setDoPrint(e.target.checked)} />
          Print
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={doPush} onChange={(e) => setDoPush(e.target.checked)} />
          Push notify
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={asSurprise} onChange={(e) => setAsSurprise(e.target.checked)} />
          Surprise (QR on printer only)
        </label>
        {asSurprise ? (
          <input
            className="w-full rounded-lg border border-stone-700 bg-stone-900 px-3 py-2 text-sm"
            value={surpriseTeaser}
            onChange={(e) => setSurpriseTeaser(e.target.value)}
          />
        ) : null}
        <button
          type="button"
          className="w-full rounded-xl bg-stone-100 py-3 text-sm font-medium text-stone-900"
          onClick={() => create().catch((e) => setMsg(e.message))}
        >
          Save schedule
        </button>
      </div>

      {msg ? <p className="mt-2 text-sm text-amber-300">{msg}</p> : null}

      <ul className="mt-6 space-y-2 text-sm">
        {rows.map((r) => (
          <li key={r.id} className="rounded-lg bg-stone-900 px-3 py-2">
            <div className="font-medium">{r.title || "Scheduled note"}</div>
            <div className="text-xs text-stone-500">
              {r.recurrence}
              {r.recurrence === "YEARLY"
                ? ` · ${r.yearlyMonth}/${r.yearlyDay} @ ${r.triggerTime}`
                : r.scheduledAt
                  ? ` · ${r.scheduledAt}`
                  : null}{" "}
              · {r.enabled ? "on" : "off"}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}