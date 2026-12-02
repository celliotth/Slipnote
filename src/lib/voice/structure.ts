import { voiceConfig } from "@/config/voice";
import { openAiUrl } from "./openai-url";
import { logEvent } from "@/lib/log";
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
    const res = await fetch(openAiUrl(voiceConfig.llm.baseUrl, "/chat/completions"), {
      signal: AbortSignal.timeout(60_000),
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
    if (!res.ok) {
      // The AI step is optional, so the note still works, but say why the AI was skipped.
      logEvent("warn", "voice", `The AI step was skipped: the AI server answered ${res.status}`, "see Troubleshooting → Voice notes and AI");
      return base;
    }
    const data = (await res.json()) as {
      choices?: { message?: { content?: string } }[];
    };
    const content = data.choices?.[0]?.message?.content ?? "";
    const parsed = parseLlmStructuredJson(content, transcript);
    return parsed ?? base;
  } catch (err) {
    logEvent("warn", "voice", "The AI step was skipped: could not reach the AI server", err instanceof Error ? err.message : String(err));
    return base;
  }
}