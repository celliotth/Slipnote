import { describe, expect, it } from "vitest";
import { mergeVoice, type StoredVoice } from "./merge";

const empty: StoredVoice = { transcribeUrl: "", transcribeKey: "", transcribeModel: "", llmUrl: "", llmKey: "", llmModel: "" };
const env = (over: Record<string, unknown> = {}) =>
  ({
    transcribe: { baseUrl: "", apiKey: "", model: "whisper-1", enabled: false },
    llm: { baseUrl: "http://ollama:11434/v1", apiKey: "", model: "llama3.2:3b", enabled: false },
    rateLimit: { transcribeMax: 20, structureMax: 30, windowMs: 3600000 },
    deleteAudioAfterTranscribe: true,
    ...over,
  }) as never;

describe("mergeVoice", () => {
  it("is off when nothing is set anywhere", () => {
    const v = mergeVoice(null, env());
    expect(v.transcribe.enabled).toBe(false);
    expect(v.llm.enabled).toBe(false);
    expect(v.transcribe.source).toBe("none");
  });
  it("a key typed in the app alone points at OpenAI", () => {
    const v = mergeVoice({ ...empty, transcribeKey: "sk-abc", llmKey: "sk-abc" }, env());
    expect(v.transcribe).toMatchObject({ enabled: true, baseUrl: "https://api.openai.com/v1", apiKey: "sk-abc", model: "whisper-1", source: "app" });
    expect(v.llm).toMatchObject({ enabled: true, baseUrl: "https://api.openai.com/v1", source: "app" });
  });
  it("a saved address and model beat the container's", () => {
    const e = env({ transcribe: { baseUrl: "http://old:8000", apiKey: "", model: "whisper-1", enabled: true } });
    const v = mergeVoice({ ...empty, transcribeUrl: "http://192.168.12.232:8000", transcribeModel: "small" }, e);
    expect(v.transcribe).toMatchObject({ baseUrl: "http://192.168.12.232:8000", model: "small", source: "app" });
  });
  it("blank fields fall back to the container's settings", () => {
    const e = env({ transcribe: { baseUrl: "http://old:8000", apiKey: "k", model: "m", enabled: true } });
    const v = mergeVoice(empty, e);
    expect(v.transcribe).toMatchObject({ baseUrl: "http://old:8000", apiKey: "k", model: "m", source: "container", enabled: true });
  });
  it("a saved key with a local address keeps that address", () => {
    const v = mergeVoice({ ...empty, llmUrl: "http://192.168.12.232:11434/v1/", llmKey: "x" }, env());
    expect(v.llm.baseUrl).toBe("http://192.168.12.232:11434/v1");
  });
});
