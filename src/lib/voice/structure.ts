import { resolveVoice } from "./settings";
import { openAiUrl } from "./openai-url";
import type { Person } from "./people";
import { logEvent } from "@/lib/log";
import { structureTranscriptHeuristic } from "./heuristic";
import { parseLlmStructuredJson } from "./parse-llm";
import type { StructuredVoiceNote } from "./types";
import { tidyText, tidyTitle } from "@/lib/text/clean";

const SYSTEM_PROMPT = `You structure household voice notes into JSON only.
Schema:
{"title":string,"summary":string,"suggestedListTitle":string,"body":string,"items":[{"title":string,"dueAt":ISO8601|null,"selected":boolean,"assignee":string}]}
Rules:
- Infer due dates from phrases like "Friday", "tomorrow", "next week".
- suggestedListTitle should match shopping/home/errands when obvious.
- items are concrete action items; selected defaults true. Write each title as a short imperative ("Take out the trash").
- Split a list of chores into separate items. One item per task.
- assignee is the first name of the household member the task is for. Use "me" for the speaker's own tasks and whenever it is unclear.
  "tell Rhonda to feed the dogs" is an item "Feed the dogs" with assignee "Rhonda". "I need to do laundry" is assignee "me".
  Only use names from the household list.
- Correct spelling, grammar and wording in every title, summary and body, as if a careful person wrote it, keeping the meaning.
  Fix typing slips ("tha ti need" is "that I need", "laudry" is "laundry").
- Remove spoken filler words such as "um", "uh", "okay so", "you know", "like" and repeated words. Never keep them in titles.
- Do not invent tasks that were not said. Keep names exactly as given in the household list.
- Output JSON only, no markdown.`;

export async function structureTranscript(
  rawTranscript: string,
  listNames: string[],
  opts: { people?: Person[]; meId?: string | null; spoken?: boolean } = {},
): Promise<StructuredVoiceNote> {
  const cleaned = tidyText(rawTranscript, { spoken: opts.spoken });
  return polish(await structureCleaned(cleaned, listNames, opts));
}

function polish(note: StructuredVoiceNote): StructuredVoiceNote {
  return {
    ...note,
    title: tidyTitle(note.title),
    summary: tidyText(note.summary),
    body: tidyText(note.body),
    items: note.items.map((i) => ({ ...i, title: tidyTitle(i.title) })).filter((i) => i.title.length > 0),
  };
}

async function structureCleaned(
  transcript: string,
  listNames: string[],
  opts: { people?: Person[]; meId?: string | null },
): Promise<StructuredVoiceNote> {
  const base = structureTranscriptHeuristic(transcript, listNames, new Date(), opts);
  const voice = await resolveVoice();
  if (!voice.llm.enabled) return base;

  try {
    const me = opts.people?.find((p) => p.id === opts.meId);
    const userLists = [
      listNames.length > 0 ? `Household lists: ${listNames.join(", ")}.` : "",
      opts.people && opts.people.length > 0 ? `Household members: ${opts.people.map((p) => p.name).join(", ")}.` : "",
      me ? `The speaker is ${me.name}.` : "",
    ]
      .filter(Boolean)
      .join("\n");
    const res = await fetch(openAiUrl(voice.llm.baseUrl, "/chat/completions"), {
      signal: AbortSignal.timeout(60_000),
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(voice.llm.apiKey
          ? { Authorization: `Bearer ${voice.llm.apiKey}` }
          : {}),
      },
      body: JSON.stringify({
        model: voice.llm.model,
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
    const parsed = parseLlmStructuredJson(content, transcript, opts);
    return parsed ?? base;
  } catch (err) {
    logEvent("warn", "voice", "The AI step was skipped: could not reach the AI server", err instanceof Error ? err.message : String(err));
    return base;
  }
}