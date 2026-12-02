import type { voiceConfig } from "@/config/voice";

export interface ServiceConfig {
  baseUrl: string;
  apiKey: string;
  model: string;
  enabled: boolean;
  /** Where the effective values come from: saved in the app, or the container's settings. */
  source: "app" | "container" | "none";
}

export interface ResolvedVoice {
  transcribe: ServiceConfig;
  llm: ServiceConfig;
  deleteAudioAfterTranscribe: boolean;
}

export interface StoredVoice {
  transcribeUrl: string;
  transcribeKey: string;
  transcribeModel: string;
  llmUrl: string;
  llmKey: string;
  llmModel: string;
}

const OPENAI = "https://api.openai.com/v1";

/** What is saved in the app wins; anything left blank falls back to the container's settings. Pure, so it is easy to test. */
export function mergeVoice(stored: StoredVoice | null, env: typeof voiceConfig): ResolvedVoice {
  const s = stored ?? { transcribeUrl: "", transcribeKey: "", transcribeModel: "", llmUrl: "", llmKey: "", llmModel: "" };

  const tUrl = s.transcribeUrl.trim();
  const tKey = s.transcribeKey;
  const tApp = Boolean(tUrl || tKey);
  const tBase = tUrl || (tKey && !env.transcribe.baseUrl ? OPENAI : "") || env.transcribe.baseUrl;
  const transcribe: ServiceConfig = {
    baseUrl: tBase,
    apiKey: tKey || env.transcribe.apiKey,
    model: s.transcribeModel.trim() || env.transcribe.model,
    enabled: tApp ? Boolean(tBase) : env.transcribe.enabled,
    source: tApp ? "app" : env.transcribe.enabled ? "container" : "none",
  };

  const lUrl = s.llmUrl.trim();
  const lKey = s.llmKey;
  const lApp = Boolean(lUrl || lKey);
  const lBase = lUrl || (lKey && !env.llm.apiKey ? OPENAI : "") || env.llm.baseUrl;
  const llm: ServiceConfig = {
    baseUrl: lBase.replace(/\/$/, ""),
    apiKey: lKey || env.llm.apiKey,
    model: s.llmModel.trim() || env.llm.model,
    enabled: lApp ? true : env.llm.enabled,
    source: lApp ? "app" : env.llm.enabled ? "container" : "none",
  };

  return { transcribe, llm, deleteAudioAfterTranscribe: env.deleteAudioAfterTranscribe };
}

