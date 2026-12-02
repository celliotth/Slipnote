"use client";

import { useCallback, useEffect, useState } from "react";
import { clientApi, type VoiceSettingsWire } from "@/lib/client-api";

type Part = "transcribe" | "llm";

const PRESETS: Record<Part, { url: string; model: string; label: string }> = {
  transcribe: { url: "https://api.openai.com/v1", model: "whisper-1", label: "Use OpenAI" },
  llm: { url: "https://api.openai.com/v1", model: "gpt-4o-mini", label: "Use OpenAI" },
};

/** Admin form for the speech-to-text and AI connections. Keys are saved encrypted and never shown again. */
export function VoiceSetupForm({ onSaved }: { onSaved?: () => void }) {
  const [saved, setSaved] = useState<VoiceSettingsWire | null>(null);
  const [form, setForm] = useState({ transcribeUrl: "", transcribeKey: "", transcribeModel: "", llmUrl: "", llmKey: "", llmModel: "" });
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const s = await clientApi.voiceSettings();
    setSaved(s);
    setForm({ transcribeUrl: s.transcribe.url, transcribeKey: "", transcribeModel: s.transcribe.model, llmUrl: s.llm.url, llmKey: "", llmModel: s.llm.model });
  }, []);

  useEffect(() => {
    load().catch(() => setSaved(null));
  }, [load]);

  if (!saved) return null;

  const input =
    "w-full rounded-lg border border-stone-700 bg-stone-900 px-3 py-2.5 text-[15px] outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]";
  const btn =
    "rounded-lg border border-[var(--line)] px-3 py-1.5 text-sm outline-none hover:bg-[var(--surface)] focus-visible:ring-2 focus-visible:ring-[var(--accent)] disabled:opacity-40";

  async function save() {
    setBusy(true);
    setMsg(null);
    try {
      const body: Record<string, string> = {
        transcribeUrl: form.transcribeUrl,
        transcribeModel: form.transcribeModel,
        llmUrl: form.llmUrl,
        llmModel: form.llmModel,
      };
      // A blank key box means "keep the one already saved".
      if (form.transcribeKey.trim()) body.transcribeKey = form.transcribeKey;
      if (form.llmKey.trim()) body.llmKey = form.llmKey;
      setSaved(await clientApi.saveVoiceSettings(body));
      setForm((f) => ({ ...f, transcribeKey: "", llmKey: "" }));
      setMsg({ ok: true, text: "Saved. Press Test to check the connection." });
      onSaved?.();
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : String(e) });
    } finally {
      setBusy(false);
    }
  }

  async function removeKey(part: Part) {
    setBusy(true);
    try {
      setSaved(await clientApi.saveVoiceSettings(part === "transcribe" ? { transcribeKey: "" } : { llmKey: "" }));
      setMsg({ ok: true, text: "Key removed." });
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : String(e) });
    } finally {
      setBusy(false);
    }
  }

  const group = (part: Part, title: string, help: string) => {
    const s = saved[part];
    const k = part === "transcribe" ? ("transcribeKey" as const) : ("llmKey" as const);
    const u = part === "transcribe" ? ("transcribeUrl" as const) : ("llmUrl" as const);
    const m = part === "transcribe" ? ("transcribeModel" as const) : ("llmModel" as const);
    return (
      <fieldset className="mt-4 space-y-2">
        <legend className="text-[15px] font-medium">{title}</legend>
        <p className="text-sm text-[var(--muted)]">{help}</p>
        {s.source === "container" ? (
          <p className="text-xs text-[var(--muted)]">Right now this uses the container&apos;s own settings. Anything you save here takes over.</p>
        ) : null}
        <button type="button" className={btn} onClick={() => setForm((f) => ({ ...f, [u]: PRESETS[part].url, [m]: PRESETS[part].model }))}>
          {PRESETS[part].label}
        </button>
        <label className="block text-xs text-[var(--muted)]">
          API key
          <input
            className={`${input} mt-1`}
            type="password"
            autoComplete="off"
            placeholder={s.hasKey ? "A key is saved. Type a new one to replace it." : "Paste the key here"}
            value={form[k]}
            onChange={(e) => setForm({ ...form, [k]: e.target.value })}
          />
        </label>
        {s.hasKey ? (
          <button type="button" className="text-xs text-[var(--muted)] underline" onClick={() => removeKey(part)}>
            Remove the saved key
          </button>
        ) : null}
        <label className="block text-xs text-[var(--muted)]">
          Address (leave empty for OpenAI when you have a key)
          <input className={`${input} mt-1`} inputMode="url" placeholder="https://api.openai.com/v1" value={form[u]} onChange={(e) => setForm({ ...form, [u]: e.target.value })} />
        </label>
        <label className="block text-xs text-[var(--muted)]">
          Model (optional)
          <input className={`${input} mt-1`} placeholder={s.effectiveModel} value={form[m]} onChange={(e) => setForm({ ...form, [m]: e.target.value })} />
        </label>
      </fieldset>
    );
  };

  return (
    <details className="mt-3 rounded-2xl border border-[var(--line)] p-4" open={!saved.transcribe.hasKey && saved.transcribe.source === "none"}>
      <summary className="cursor-pointer text-[15px] font-medium outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]">Set up</summary>
      <p className="mt-2 text-sm text-[var(--muted)]">
        Paste your keys here. They are stored encrypted on your server and are never shown again. Nothing else is needed in the container settings.
      </p>
      {group("transcribe", "Speech to text", "Turns a recording into words (OpenAI Whisper, or a Whisper server on your network).")}
      {group("llm", "AI that organizes the note", "Turns the words into a tidy note and to-dos (OpenAI, or Ollama on your network).")}
      {msg ? <p className={`mt-3 text-sm ${msg.ok ? "text-emerald-400" : "text-[var(--ember)]"}`}>{msg.text}</p> : null}
      <button
        type="button"
        disabled={busy}
        className="glow-accent mt-4 w-full rounded-xl bg-[var(--accent)] py-2.5 text-[15px] font-semibold text-[var(--background)] disabled:opacity-40"
        onClick={() => save()}
      >
        {busy ? "Saving…" : "Save"}
      </button>
    </details>
  );
}
