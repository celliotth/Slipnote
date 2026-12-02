import { voiceConfig } from "@/config/voice";
import { openAiUrl } from "./openai-url";

export interface VoiceCheck {
  configured: boolean;
  ok: boolean;
  /** Where it points (host and port only, never the key). */
  host: string;
  model: string;
  message: string;
  hint?: string;
}

function hostOf(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}

type Probe = { status: number; ids: string[] } | { error: string };

async function probe(base: string, apiKey: string): Promise<Probe> {
  try {
    const res = await fetch(openAiUrl(base, "/models"), {
      headers: apiKey ? { Authorization: `Bearer ${apiKey}` } : undefined,
      signal: AbortSignal.timeout(6000),
    });
    let ids: string[] = [];
    if (res.ok) {
      const body = (await res.json().catch(() => null)) as { data?: { id?: string }[]; models?: { name?: string; id?: string }[] } | null;
      ids = [...(body?.data ?? []), ...(body?.models ?? [])].map((m) => ("id" in m && m.id) || ("name" in m && m.name) || "").filter(Boolean) as string[];
    }
    return { status: res.status, ids };
  } catch (err) {
    const cause = err instanceof Error && err.cause instanceof Error ? err.cause.message : err instanceof Error ? err.message : String(err);
    return { error: cause };
  }
}

function judge(kind: "speech" | "ai", base: string, apiKey: string, model: string, result: Probe): VoiceCheck {
  const host = hostOf(base);
  const common = { configured: true, host, model };
  if ("error" in result) {
    return {
      ...common,
      ok: false,
      message: `Could not reach ${host}.`,
      hint: `${result.error}. Check the address and port, and that the container is running. Use the server's IP address, not a name only your computer knows.`,
    };
  }
  if (result.status === 401 || result.status === 403) {
    return { ...common, ok: false, message: `${host} refused the API key.`, hint: "Check the key is correct and has not expired." };
  }
  if (result.status >= 400) {
    return {
      ...common,
      ok: true,
      message: `Reached ${host}; it does not list its models (answered ${result.status}), which some servers don't.`,
    };
  }
  const has = result.ids.length === 0 || result.ids.some((id) => id === model || id.startsWith(`${model}:`) || id.endsWith(`/${model}`));
  if (!has) {
    const sample = result.ids.slice(0, 5).join(", ");
    return {
      ...common,
      ok: kind === "speech",
      message: `Reached ${host}, but it has no model called "${model}". It has: ${sample}.`,
      hint: kind === "ai" ? `Download it (for Ollama: ollama pull ${model}) or change the model name in the container settings.` : "Change the model name in the container settings if transcription fails.",
    };
  }
  void apiKey;
  return { ...common, ok: true, message: `Connected to ${host}${model ? `. Model "${model}" is available.` : "."}` };
}

export function voiceSummary() {
  return {
    speech: { configured: voiceConfig.transcribe.enabled, host: voiceConfig.transcribe.enabled ? hostOf(voiceConfig.transcribe.baseUrl) : "", model: voiceConfig.transcribe.model },
    ai: { configured: voiceConfig.llm.enabled, host: voiceConfig.llm.enabled ? hostOf(voiceConfig.llm.baseUrl) : "", model: voiceConfig.llm.model },
  };
}

export async function checkSpeech(): Promise<VoiceCheck> {
  const c = voiceConfig.transcribe;
  if (!c.enabled || !c.baseUrl) {
    return {
      configured: false,
      ok: false,
      host: "",
      model: c.model,
      message: "Not set up. You can still type or dictate a note with your phone's keyboard microphone.",
      hint: "Set the speech-to-text address in the container settings (SLIPNOTE_TRANSCRIBE_URL), or an API key.",
    };
  }
  return judge("speech", c.baseUrl, c.apiKey, c.model, await probe(c.baseUrl, c.apiKey));
}

export async function checkAi(): Promise<VoiceCheck> {
  const c = voiceConfig.llm;
  if (!c.enabled) {
    return {
      configured: false,
      ok: false,
      host: "",
      model: c.model,
      message: "Not set up. Notes are still split into items with a simple built-in method.",
      hint: "Set the AI address in the container settings (SLIPNOTE_LLM_BASE_URL), or an API key.",
    };
  }
  return judge("ai", c.baseUrl, c.apiKey, c.model, await probe(c.baseUrl, c.apiKey));
}
