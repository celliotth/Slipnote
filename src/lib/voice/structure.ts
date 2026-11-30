import { voiceConfig } from "@/config/voice";
import { structureTranscriptHeuristic } from "./heuristic";
import { parseLlmStructuredJson } from "./parse-llm";
import type { StructuredVoiceNote } from "./types";

const SYSTEM_PROMPT = `You structure household voice notes into JSON only.
Schema:
{"title":string,"summary":string,"suggestedListTitle":string,"body":string,"items":[{"title":string,"dueAt":ISO8601|null,"selected":boolean}]}
Rules:
- Infer due dates from phrases like "Friday", "tomorrow", "next week".
- suggestedListTitle should match shopping/home/errands when obvious.
- items are concrete action items; selected defaults true.
- Output JSON only, no markdown.`;

export async function structureTranscript(
  transcript: string,
  listNames: string[],
): Promise<StructuredVoiceNote> {
  const base = structureTranscriptHeuristic(transcript, listNames);
  if (!voiceConfig.llm.enabled) return base;

  try {
    const userLists =
      listNames.length > 0 ? `Household lists: ${listNames.join(", ")}.` : "";
    const res = await fetch(`${voiceConfig.llm.baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(voiceConfig.llm.apiKey
          ? { Authorization: `Bearer ${voiceConfig.llm.apiKey}` }
          : {}),
      },
      body: JSON.stringify({
        model: voiceConfig.llm.model,
        temperature: 0.2,
        messages: [
          { role: "system", content: SYSTEM_PROMPT },
          {
            role: "user",
            content: `${userLists}\nTranscript:\n${transcript}`,
          },
        ],
      }),
    });
    if (!res.ok) return base;
    const data = (await res.json()) as {
      choices?: { message?: { content?: string } }[];
    };
    const content = data.choices?.[0]?.message?.content ?? "";
    const parsed = parseLlmStructuredJson(content, transcript);
    return parsed ?? base;
  } catch {
    return base;
  }
}