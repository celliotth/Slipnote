import { z } from "zod";
import type { StructuredVoiceNote } from "./types";
import { resolveAssignee, type Person } from "./people";

const llmSchema = z.object({
  title: z.string().min(1).max(120),
  summary: z.string().max(500),
  suggestedListTitle: z.string().max(80),
  body: z.string().max(4000),
  items: z.array(
    z.object({
      title: z.string().min(1).max(200),
      dueAt: z.string().datetime().nullable().optional(),
      selected: z.boolean().optional(),
      /** Name of the person the task is for, or "me". */
      assignee: z.string().max(80).nullable().optional(),
    }),
  ),
});

export function parseLlmStructuredJson(
  raw: string,
  fallbackTranscript: string,
  opts: { people?: Person[]; meId?: string | null } = {},
): StructuredVoiceNote | null {
  const jsonMatch = raw.match(/\{[\s\S]*\}/);
  if (!jsonMatch) return null;
  try {
    const parsed = llmSchema.safeParse(JSON.parse(jsonMatch[0]!));
    if (!parsed.success) return null;
    return {
      title: parsed.data.title,
      summary: parsed.data.summary,
      suggestedListTitle: parsed.data.suggestedListTitle || "This week",
      body: parsed.data.body || fallbackTranscript,
      items: parsed.data.items.map((i) => ({
        title: i.title,
        dueAt: i.dueAt ?? null,
        selected: i.selected ?? true,
        assigneeId: opts.meId ? resolveAssignee(i.assignee, opts.people ?? [], opts.meId) : null,
      })),
      source: "llm",
    };
  } catch {
    return null;
  }
}