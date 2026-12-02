import {
  addDays,
  nextFriday,
  nextMonday,
  nextTuesday,
  nextWednesday,
  nextThursday,
  nextSaturday,
  nextSunday,
  startOfDay,
} from "date-fns";
import type { StructuredActionItem, StructuredVoiceNote } from "./types";
import { findPerson, type Person } from "./people";

const ACTION_PREFIXES = /^(?:please\s+)?(?:remember to|don't forget to|need to|i need to|we need to|get|buy|pick up|call|text|email|schedule|take|bring)\s+/i;

export function parseSpokenDueDate(text: string, now = new Date()): Date | null {
  const lower = text.toLowerCase();
  const dayMap: Record<string, () => Date> = {
    monday: () => nextMonday(now),
    tuesday: () => nextTuesday(now),
    wednesday: () => nextWednesday(now),
    thursday: () => nextThursday(now),
    friday: () => nextFriday(now),
    saturday: () => nextSaturday(now),
    sunday: () => nextSunday(now),
  };
  for (const [name, fn] of Object.entries(dayMap)) {
    if (lower.includes(name)) return startOfDay(fn());
  }
  if (/\btomorrow\b/.test(lower)) return startOfDay(addDays(now, 1));
  if (/\btoday\b/.test(lower)) return startOfDay(now);
  return null;
}

function splitSentences(transcript: string): string[] {
  return transcript
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 2);
}

const ACTION_VERBS =
  "do|take|unload|load|feed|walk|call|buy|pick|clean|wash|fold|put|make|send|pay|book|schedule|bring|fix|empty|vacuum|mow|water|text|email|return|wipe|sweep|cook|order|drop|check|change|set|tell|ask|remind|have|get|start|finish|water|organize|sort|dust|mop|iron|charge|refill|restock";

// "tell Rhonda to feed the dogs", "ask Sam to call the vet", "remind Rhonda to ..."
const DELEGATE = new RegExp(`^(?:and\\s+)?(?:tell|ask|remind|have|get)\\s+([A-Za-z][\\w'’-]*)\\s+to\\s+(.+)$`, "i");
// "Rhonda needs to feed the dogs", "Rhonda should ..."
const NEEDS = /^(?:and\s+)?([A-Z][\w'’-]*)\s+(?:needs|has|have|should|must|will|is going)\s+to\s+(.+)$/;
const LEAD_IN =
  /^(?:(?:ok(?:ay)?|so|hey|alright|um+|uh+)[,.]?\s+)*(?:i|we)\s+(?:need|have|got|want|should|must|gotta|ought)\s+to\s+|^(?:remember to|don't forget to|dont forget to|make sure (?:i|we) )\s*/i;

function looksLikeAction(sentence: string): boolean {
  if (DELEGATE.test(sentence) || /\b(?:tell|ask|remind)\s+[A-Za-z][\w'’-]*\s+to\b/i.test(sentence)) return true;
  if (LEAD_IN.test(sentence)) return true;
  if (/^[-*•]\s/.test(sentence)) return true;
  if (ACTION_PREFIXES.test(sentence)) return true;
  if (/\b(by|before)\s+(monday|tuesday|wednesday|thursday|friday|saturday|sunday|tomorrow)\b/i.test(sentence))
    return true;
  return false;
}

function cleanBullet(sentence: string): string {
  return sentence.replace(/^[-*•]\s*/, "").trim();
}

const capitalize = (t: string) => (t ? t[0]!.toUpperCase() + t.slice(1) : t);

/**
 * Turn one spoken sentence into tasks. "I need to do laundry, take out the trash, and tell Rhonda
 * to feed the dogs" becomes three tasks for the speaker and one for Rhonda.
 */
export function splitIntoTasks(
  sentence: string,
  people: Person[] = [],
  meId: string | null = null,
  now = new Date(),
): StructuredActionItem[] {
  const body = cleanBullet(sentence).replace(LEAD_IN, "").replace(/[.!?]+$/, "").trim();
  const splitter = new RegExp(
    `\\s*;\\s*|,\\s*(?:and\\s+)?|\\s+and\\s+(?=(?:${ACTION_VERBS})\\b)|\\s+then\\s+`,
    "i",
  );
  const parts = body.split(splitter).map((p) => p.trim()).filter((p) => p.length > 1);
  const out: StructuredActionItem[] = [];
  for (const part of parts) {
    let who: Person | null = null;
    let text = part.replace(/^and\s+/i, "");
    const m = DELEGATE.exec(text) ?? NEEDS.exec(text);
    if (m) {
      const person = findPerson(m[1]!, people);
      if (person) {
        who = person;
        text = m[2]!.trim();
      }
    }
    out.push({
      title: capitalize(text).slice(0, 200),
      dueAt: parseSpokenDueDate(part, now)?.toISOString() ?? null,
      selected: true,
      assigneeId: who?.id ?? meId,
    });
  }
  return out;
}

export function structureTranscriptHeuristic(
  transcript: string,
  listNames: string[] = [],
  now = new Date(),
  opts: { people?: Person[]; meId?: string | null } = {},
): StructuredVoiceNote {
  const trimmed = transcript.trim();
  const sentences = splitSentences(trimmed);
  const actionSentences = sentences.filter(looksLikeAction);
  const narrative = sentences.filter((s) => !looksLikeAction(s));

  const people = opts.people ?? [];
  const meId = opts.meId ?? null;
  const items = (actionSentences.length ? actionSentences : sentences.slice(0, 5)).flatMap((sentence) => {
    const tasks = splitIntoTasks(sentence, people, meId, now);
    return tasks.length > 0
      ? tasks
      : [{ title: cleanBullet(sentence).slice(0, 200), dueAt: parseSpokenDueDate(sentence)?.toISOString() ?? null, selected: true, assigneeId: meId }];
  });

  const title =
    narrative[0]?.slice(0, 80) ||
    items[0]?.title?.slice(0, 60) ||
    trimmed.slice(0, 60) ||
    "Voice note";

  const summary =
    narrative.slice(0, 2).join(" ").slice(0, 300) ||
    trimmed.slice(0, 200) ||
    "Captured from voice.";

  const lower = trimmed.toLowerCase();
  let suggestedListTitle = "This week";
  if (/\bshop|grocery|store|buy\b/.test(lower)) suggestedListTitle = "Shopping";
  else if (/\bchore|house|clean|fix\b/.test(lower)) suggestedListTitle = "Home";
  for (const name of listNames) {
    if (lower.includes(name.toLowerCase())) {
      suggestedListTitle = name;
      break;
    }
  }

  return {
    title,
    summary,
    suggestedListTitle,
    body: trimmed,
    items,
    source: "heuristic",
  };
}