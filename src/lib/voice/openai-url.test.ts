import { describe, expect, it } from "vitest";
import { openAiUrl } from "./openai-url";

describe("openAiUrl", () => {
  it("adds /v1 to a bare host", () => {
    expect(openAiUrl("http://whisper:8000", "/audio/transcriptions")).toBe("http://whisper:8000/v1/audio/transcriptions");
    expect(openAiUrl("http://192.168.12.232:11434/", "/chat/completions")).toBe("http://192.168.12.232:11434/v1/chat/completions");
  });
  it("does not double /v1 (the old .env example had one)", () => {
    expect(openAiUrl("http://whisper:9000/v1", "/audio/transcriptions")).toBe("http://whisper:9000/v1/audio/transcriptions");
    expect(openAiUrl("https://api.openai.com/v1/", "/chat/completions")).toBe("https://api.openai.com/v1/chat/completions");
  });
  it("leaves servers with their own prefix alone", () => {
    expect(openAiUrl("https://openrouter.ai/api/v1", "/chat/completions")).toBe("https://openrouter.ai/api/v1/chat/completions");
    expect(openAiUrl("https://generativelanguage.googleapis.com/v1beta/openai", "/chat/completions")).toBe(
      "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
    );
  });
  it("uses a full endpoint address as typed", () => {
    expect(openAiUrl("http://x:8000/v1/audio/transcriptions", "/audio/transcriptions")).toBe("http://x:8000/v1/audio/transcriptions");
  });
});
