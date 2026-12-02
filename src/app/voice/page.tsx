"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useState } from "react";
import { useVoiceRecorder } from "@/hooks/useVoiceRecorder";
import { ReceiptPreview } from "@/components/ReceiptPreview";
import { VisibilityToggle, type VisibilityChoice } from "@/components/VisibilityToggle";
import { QUICK_PRINT_TEMPLATES, type QuickPrintTemplateId } from "@/config/quick-print";
import {
  clientApi,
  setCsrfToken,
  type PreviewItemWire,
  type StructuredActionItemWire,
  type StructuredVoiceNoteWire,
} from "@/lib/client-api";

type Step = "capture" | "review" | "processing" | "quick" | "shopping";

export default function VoicePage() {
  return (
    <Suspense
      fallback={
        <p className="min-h-dvh bg-stone-950 px-4 py-10 text-center text-stone-400">Loading…</p>
      }
    >
      <VoicePageContent />
    </Suspense>
  );
}

function VoicePageContent() {
  const searchParams = useSearchParams();
  const shoppingMode = searchParams.get("mode") === "shopping";
  const { recording, micDenied, unsupported, start, stop } = useVoiceRecorder();
  const [step, setStep] = useState<Step>("capture");
  const [transcript, setTranscript] = useState("");
  const [people, setPeople] = useState<{ id: string; name: string }[]>([]);
  const [meId, setMeId] = useState("");
  const [keepNote, setKeepNote] = useState(true);
  const [notify, setNotify] = useState(true);
  const [structured, setStructured] = useState<StructuredVoiceNoteWire | null>(null);
  const [listTitle, setListTitle] = useState("This week");
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<PreviewItemWire[] | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [visibility, setVisibility] = useState<VisibilityChoice>("shared");
  const [listVisibility, setListVisibility] = useState<VisibilityChoice>("shared");
  const [quickTemplate, setQuickTemplate] = useState<QuickPrintTemplateId>("thinking");

  useEffect(() => {
    clientApi
      .me()
      .then((me) => {
        if (me.csrfToken) setCsrfToken(me.csrfToken);
        if (me.user.mustChangePassword) window.location.href = "/login/change-password";
        setVisibility(me.user.defaultNoteVisibility);
        return clientApi.householdPeople();
      })
      .then((hp) => {
        if (!hp) return;
        setPeople(hp.people);
        setMeId(hp.me);
      })
      .catch(() => {
        window.location.href = "/login";
      });
  }, []);

  const applyStructured = useCallback((s: StructuredVoiceNoteWire) => {
    setStructured(s);
    setListTitle(s.suggestedListTitle);
    setTranscript(s.body);
  }, []);

  const structureFromText = useCallback(
    async (text: string) => {
      setStep("processing");
      setError(null);
      try {
        const res = await clientApi.voiceStructure(text);
        applyStructured(res.structured);
        setStep("review");
      } catch (e) {
        setError(e instanceof Error ? e.message : "Could not structure note");
        setStep("capture");
      }
    },
    [applyStructured],
  );

  // A note typed on the Notes screen can be sent here to become to-dos.
  useEffect(() => {
    let draft: string | null = null;
    try {
      draft = sessionStorage.getItem("slipnote.draft");
      if (draft) sessionStorage.removeItem("slipnote.draft");
    } catch {
      /* storage unavailable: the person can paste it instead */
    }
    if (draft) {
      setTranscript(draft);
      void structureFromText(draft);
    }
  }, [structureFromText]);

  async function transcribeBlob(blob: Blob, nextStep: Step) {
    setStep("processing");
    setError(null);
    try {
      const res = await clientApi.voiceTranscribe(blob);
      setTranscript(res.transcript);
      if (nextStep === "quick") {
        setStep("quick");
      } else if (nextStep === "shopping") {
        const added = await clientApi.shoppingVoiceAdd(res.transcript);
        setStatus(`Added ${added.items.length} item(s) to shopping`);
        window.location.href = "/shopping";
      } else {
        applyStructured(res.structured);
        setStep("review");
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Transcription failed");
      setStep("capture");
    }
  }

  async function onMicTap() {
    if (recording) {
      const blob = stop();
      if (!blob) {
        setError("No audio captured — try again or type your note.");
        return;
      }
      await transcribeBlob(blob, shoppingMode ? "shopping" : "review");
    } else {
      await start();
    }
  }

  async function onQuickMicTap() {
    if (recording) {
      const blob = stop();
      if (!blob) {
        setError("No audio captured.");
        return;
      }
      await transcribeBlob(blob, "quick");
    } else {
      await start();
    }
  }

  async function quickPrintFromVoice() {
    setStatus(null);
    try {
      await clientApi.quickPrint({
        template: quickTemplate,
        body: transcript.trim(),
        enqueue: true,
      });
      setStatus("Quick print queued — not saved");
      setTranscript("");
      setStep("capture");
    } catch (e) {
      setStatus(e instanceof Error ? e.message : "Print failed");
    }
  }

  function updateItem(index: number, patch: Partial<StructuredActionItemWire>) {
    if (!structured) return;
    setStructured({
      ...structured,
      items: structured.items.map((it, i) => (i === index ? { ...it, ...patch } : it)),
    });
  }

  function removeItem(index: number) {
    if (!structured) return;
    setStructured({ ...structured, items: structured.items.filter((_, i) => i !== index) });
  }

  function addItem() {
    if (!structured) return;
    setStructured({
      ...structured,
      items: [...structured.items, { title: "", dueAt: null, selected: true, assigneeId: meId || null }],
    });
  }

  async function refreshPreview() {
    if (!structured) return;
    const res = await clientApi.printPreview({
      kind: "action-items",
      title: structured.title,
      summary: structured.summary,
      items: structured.items.filter((i) => i.selected),
    });
    setPreview(res.previewItems);
  }

  async function onSave(andPrint: boolean) {
    if (!structured) return;
    setStatus(null);
    try {
      const saved = await clientApi.voiceCommit({
        title: structured.title,
        summary: structured.summary,
        body: transcript,
        listTitle,
        items: structured.items
          .filter((i) => i.title.trim())
          .map((i) => ({ ...i, title: i.title.trim(), assigneeId: i.assigneeId ?? (meId || null) })),
        printAfterSave: andPrint,
        keepNote,
        notify,
        visibility,
        listVisibility,
      });
      if (andPrint) {
        const res = await clientApi.printPreview({
          kind: "action-items",
          title: structured.title,
          summary: structured.summary,
          items: structured.items.filter((i) => i.selected),
        });
        await clientApi.printEnqueue({
          label: structured.title,
          receipt: res.receipt,
        });
        setPreview(res.previewItems);
      }
      const told = saved.notified.length > 0 ? ` ${saved.notified.join(" and ")} ${saved.notified.length === 1 ? "was" : "were"} told.` : "";
      setStatus((andPrint ? "Saved and sent to the printer." : "Saved.") + told);
    } catch (e) {
      setStatus(e instanceof Error ? e.message : "Save failed");
    }
  }

  return (
    <div className="min-h-dvh bg-stone-950 px-4 py-5 pb-24 text-stone-100">
      <VoiceHeader />
      {shoppingMode ? (
        <p className="mb-3 rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-center text-sm text-amber-200">
          Shopping mode — speak your list; items go to{" "}
          <Link href="/shopping" className="underline">
            Shopping
          </Link>
        </p>
      ) : null}
      {error ? <p className="mb-3 text-center text-sm text-rose-400">{error}</p> : null}
      {micDenied ? (
        <p className="mb-3 text-center text-sm text-amber-300">
          Microphone blocked — type your note below instead.
        </p>
      ) : null}
      {unsupported ? (
        <p className="mb-3 text-center text-sm text-amber-300">
          Recording not supported in this browser — use the text box.
        </p>
      ) : null}

      {step === "capture" ? (
        <CapturePane
          recording={recording}
          transcript={transcript}
          onTranscript={setTranscript}
          onMic={onMicTap}
          onStructure={() => structureFromText(transcript)}
          onQuickMic={onQuickMicTap}
          onQuickFromText={() => setStep("quick")}
        />
      ) : step === "quick" ? (
        <QuickPrintPane
          template={quickTemplate}
          onTemplate={setQuickTemplate}
          transcript={transcript}
          onTranscript={setTranscript}
          onPrint={quickPrintFromVoice}
          onBack={() => setStep("capture")}
          status={status}
        />
      ) : step === "processing" ? (
        <p className="mt-20 text-center text-stone-400">Working on it…</p>
      ) : structured ? (
        <ReviewPane
          structured={structured}
          listTitle={listTitle}
          onListTitle={setListTitle}
          transcript={transcript}
          onTranscript={setTranscript}
          people={people}
          meId={meId}
          keepNote={keepNote}
          onKeepNote={setKeepNote}
          notify={notify}
          onNotify={setNotify}
          onUpdateItem={updateItem}
          onRemoveItem={removeItem}
          onAddItem={addItem}
          onEditTitle={(t) => setStructured({ ...structured, title: t })}
          onEditSummary={(s) => setStructured({ ...structured, summary: s })}
          onReparse={() => structureFromText(transcript)}
          onPreview={refreshPreview}
          onSave={() => onSave(false)}
          onPrint={() => onSave(true)}
          status={status}
          preview={preview}
          visibility={visibility}
          listVisibility={listVisibility}
          onVisibility={setVisibility}
          onListVisibility={setListVisibility}
        />
      ) : null}
    </div>
  );
}

function VoiceHeader() {
  return (
    <div className="mb-6 flex items-center justify-between">
      <h1 className="text-lg font-semibold">Voice note</h1>
    </div>
  );
}

function QuickPrintPane({
  template,
  onTemplate,
  transcript,
  onTranscript,
  onPrint,
  onBack,
  status,
}: {
  template: QuickPrintTemplateId;
  onTemplate: (t: QuickPrintTemplateId) => void;
  transcript: string;
  onTranscript: (t: string) => void;
  onPrint: () => void;
  onBack: () => void;
  status: string | null;
}) {
  return (
    <div className="mx-auto max-w-md space-y-4">
      <p className="text-center text-sm text-stone-400">Quick print only — nothing saved</p>
      <div className="flex flex-wrap justify-center gap-2">
        {QUICK_PRINT_TEMPLATES.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => onTemplate(t.id)}
            className={`rounded-full px-3 py-1 text-xs ${
              template === t.id ? "bg-amber-500 text-stone-950" : "bg-stone-800"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>
      <textarea
        className="min-h-28 w-full rounded-2xl border border-stone-700 bg-stone-900 p-4 text-sm"
        value={transcript}
        onChange={(e) => onTranscript(e.target.value)}
      />
      <button
        type="button"
        disabled={!transcript.trim()}
        onClick={onPrint}
        className="w-full rounded-xl bg-amber-500 py-3 text-sm font-semibold text-stone-950 disabled:opacity-40"
      >
        Print now
      </button>
      <button type="button" onClick={onBack} className="w-full text-sm text-stone-500">
        Back
      </button>
      {status ? <p className="text-center text-sm text-amber-300">{status}</p> : null}
    </div>
  );
}

function CapturePane({
  recording,
  transcript,
  onTranscript,
  onMic,
  onStructure,
  onQuickMic,
  onQuickFromText,
}: {
  recording: boolean;
  transcript: string;
  onTranscript: (t: string) => void;
  onMic: () => void;
  onStructure: () => void;
  onQuickMic: () => void;
  onQuickFromText: () => void;
}) {
  return (
    <div className="mx-auto max-w-md">
      <button
        type="button"
        onClick={onMic}
        className={`mx-auto flex h-40 w-40 flex-col items-center justify-center rounded-full border-4 ${
          recording
            ? "border-rose-500 bg-rose-500/20 animate-pulse"
            : "border-amber-500 bg-amber-500/10"
        }`}
      >
        <span className="text-4xl">{recording ? "■" : "🎤"}</span>
        <span className="mt-2 text-sm font-medium">
          {recording ? "Tap to stop" : "Tap to record"}
        </span>
      </button>
      <textarea
        className="mt-8 min-h-36 w-full rounded-2xl border border-stone-700 bg-stone-900 p-4 text-sm"
        placeholder="Or type / paste a note…"
        value={transcript}
        onChange={(e) => onTranscript(e.target.value)}
      />
      <button
        type="button"
        disabled={!transcript.trim()}
        onClick={onStructure}
        className="mt-4 w-full rounded-xl bg-stone-100 py-3 text-sm font-medium text-stone-900 disabled:opacity-40"
      >
        Continue with text
      </button>
      <button
        type="button"
        onClick={onQuickMic}
        className="mt-3 w-full rounded-xl border border-amber-500/60 py-3 text-sm font-medium text-amber-400"
      >
        {recording ? "Stop → quick print" : "Quick print (speak, don’t save)"}
      </button>
      <button
        type="button"
        disabled={!transcript.trim()}
        onClick={onQuickFromText}
        className="mt-2 w-full rounded-xl border border-stone-700 py-2 text-sm text-stone-300 disabled:opacity-40"
      >
        Quick print typed text
      </button>
    </div>
  );
}

function ReviewPane({
  structured,
  listTitle,
  onListTitle,
  transcript,
  onTranscript,
  people,
  meId,
  keepNote,
  onKeepNote,
  notify,
  onNotify,
  onUpdateItem,
  onRemoveItem,
  onAddItem,
  onEditTitle,
  onEditSummary,
  onReparse,
  onPreview,
  onSave,
  onPrint,
  status,
  preview,
  visibility,
  listVisibility,
  onVisibility,
  onListVisibility,
}: {
  structured: StructuredVoiceNoteWire;
  listTitle: string;
  onListTitle: (s: string) => void;
  transcript: string;
  onTranscript: (s: string) => void;
  people: { id: string; name: string }[];
  meId: string;
  keepNote: boolean;
  onKeepNote: (v: boolean) => void;
  notify: boolean;
  onNotify: (v: boolean) => void;
  onUpdateItem: (i: number, patch: Partial<StructuredActionItemWire>) => void;
  onRemoveItem: (i: number) => void;
  onAddItem: () => void;
  onEditTitle: (t: string) => void;
  onEditSummary: (s: string) => void;
  onReparse: () => void;
  onPreview: () => void;
  onSave: () => void;
  onPrint: () => void;
  status: string | null;
  preview: PreviewItemWire[] | null;
  visibility: VisibilityChoice;
  listVisibility: VisibilityChoice;
  onVisibility: (v: VisibilityChoice) => void;
  onListVisibility: (v: VisibilityChoice) => void;
}) {
  return (
    <div className="mx-auto max-w-md space-y-4">
      <p className="text-xs text-stone-500">
        Suggested by {structured.source === "llm" ? "AI" : "quick parser"} — edit anything
      </p>
      <input
        className="w-full rounded-lg border border-stone-700 bg-stone-900 px-3 py-2 font-medium"
        value={structured.title}
        onChange={(e) => onEditTitle(e.target.value)}
      />
      <textarea
        className="w-full rounded-lg border border-stone-700 bg-stone-900 px-3 py-2 text-sm"
        value={structured.summary}
        onChange={(e) => onEditSummary(e.target.value)}
        rows={2}
      />
      <VisibilityToggle value={visibility} onChange={onVisibility} compact />
      <p className="text-xs text-stone-500">New list visibility (if we create one)</p>
      <VisibilityToggle value={listVisibility} onChange={onListVisibility} compact />
      <label className="block text-xs text-stone-400">
        Add to list
        <input
          className="mt-1 w-full rounded-lg border border-stone-700 bg-stone-900 px-3 py-2 text-sm"
          value={listTitle}
          onChange={(e) => onListTitle(e.target.value)}
        />
      </label>
      <div>
        <h3 className="text-sm font-medium text-stone-300">To-dos</h3>
        <p className="mt-0.5 text-xs text-stone-500">Check the person for each one. Change it if it got it wrong.</p>
      </div>
      <ul className="space-y-2">
        {structured.items.map((item, i) => (
          <li key={i} className="rounded-xl border border-stone-800 bg-stone-900/60 p-2.5 text-sm">
            <div className="flex items-start gap-2">
              <input
                type="checkbox"
                checked={item.selected}
                onChange={() => onUpdateItem(i, { selected: !item.selected })}
                className="mt-2.5"
                aria-label="Include this to-do"
              />
              <input
                className="min-w-0 flex-1 rounded-lg border border-stone-700 bg-stone-950 px-2.5 py-2 text-[15px]"
                value={item.title}
                placeholder="What needs doing?"
                aria-label="To-do"
                onChange={(e) => onUpdateItem(i, { title: e.target.value })}
              />
              <button
                type="button"
                onClick={() => onRemoveItem(i)}
                className="mt-1 rounded-lg px-2 py-1.5 text-stone-400 hover:text-rose-400"
                aria-label="Remove this to-do"
              >
                ✕
              </button>
            </div>
            <div className="mt-2 flex items-center gap-2 pl-6">
              <label className="text-xs text-stone-500" htmlFor={`who-${i}`}>
                For
              </label>
              <select
                id={`who-${i}`}
                className="rounded-lg border border-stone-700 bg-stone-950 px-2 py-1.5 text-sm"
                value={item.assigneeId ?? meId}
                onChange={(e) => onUpdateItem(i, { assigneeId: e.target.value })}
              >
                {people.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.id === meId ? `${p.name} (me)` : p.name}
                  </option>
                ))}
              </select>
              {item.dueAt ? (
                <span className="ml-auto text-xs text-amber-400">
                  {new Date(item.dueAt).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" })}
                </span>
              ) : null}
            </div>
          </li>
        ))}
      </ul>
      <button type="button" onClick={onAddItem} className="w-full rounded-xl border border-dashed border-stone-700 py-2.5 text-sm text-stone-300">
        + Add another to-do
      </button>
      {(() => {
        const chosen = structured.items.filter((i) => i.selected && i.title.trim());
        const others = new Map<string, number>();
        for (const it of chosen) {
          const id = it.assigneeId ?? meId;
          if (id && id !== meId) others.set(id, (others.get(id) ?? 0) + 1);
        }
        const mine = chosen.length - [...others.values()].reduce((a, b) => a + b, 0);
        const parts = [
          mine > 0 ? `${mine} for you` : "",
          ...[...others].map(([id, n]) => `${n} for ${people.find((p) => p.id === id)?.name ?? "someone"}`),
        ].filter(Boolean);
        return (
          <div className="rounded-xl bg-stone-900 p-3 text-sm">
            <p className="font-medium">{parts.length > 0 ? parts.join(", ") : "No to-dos selected"}</p>
            <label className="mt-2 flex items-start gap-2 text-stone-300">
              <input type="checkbox" className="mt-1" checked={notify} onChange={(e) => onNotify(e.target.checked)} />
              <span>
                Tell the others
                <span className="block text-xs text-stone-500">Sends each person a notification that to-dos were added for them.</span>
              </span>
            </label>
            <label className="mt-2 flex items-start gap-2 text-stone-300">
              <input type="checkbox" className="mt-1" checked={keepNote} onChange={(e) => onKeepNote(e.target.checked)} />
              <span>
                Keep the note too
                <span className="block text-xs text-stone-500">Turn off to save only the to-dos.</span>
              </span>
            </label>
          </div>
        );
      })()}
      <textarea
        className="w-full rounded-lg border border-stone-700 bg-stone-900 px-3 py-2 text-xs text-stone-400"
        value={transcript}
        onChange={(e) => onTranscript(e.target.value)}
        rows={3}
      />
      <button type="button" onClick={onReparse} className="w-full text-sm text-amber-400">
        Re-parse transcript
      </button>
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={onSave}
          className="rounded-xl bg-stone-100 py-3 text-sm font-medium text-stone-900"
        >
          Process
        </button>
        <button
          type="button"
          onClick={onPrint}
          className="rounded-xl bg-amber-500 py-3 text-sm font-medium text-stone-950"
        >
          Process and print
        </button>
      </div>
      <button type="button" onClick={onPreview} className="w-full text-sm text-stone-400">
        Preview receipt
      </button>
      {status ? <p className="text-center text-sm text-amber-300">{status}</p> : null}
      {preview ? <ReceiptPreview items={preview} columns={48} /> : null}
    </div>
  );
}