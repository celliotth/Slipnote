import { describe, expect, it } from "vitest";
import { parseLlmStructuredJson } from "./parse-llm";

describe("parseLlmStructuredJson", () => {
  it("parses valid JSON from model output", () => {
    const raw = `Here you go:\n{"title":"Errands","summary":"Quick list","suggestedListTitle":"Shopping","body":"full text","items":[{"title":"Milk","dueAt":null,"selected":true}]}`;
    const parsed = parseLlmStructuredJson(raw, "fallback");
    expect(parsed?.source).toBe("llm");
    expect(parsed?.title).toBe("Errands");
    expect(parsed?.items[0]?.title).toBe("Milk");
  });

  it("returns null for invalid JSON", () => {
    expect(parseLlmStructuredJson("not json", "x")).toBeNull();
  });
});