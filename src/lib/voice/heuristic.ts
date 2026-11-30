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
import type { StructuredVoiceNote } from "./types";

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

function looksLikeAction(sentence: string): boolean {
  if (/^[-*•]\s/.test(sentence)) return true;
  if (ACTION_PREFIXES.test(sentence)) return true;
  if (/\b(by|before)\s+(monday|tuesday|wednesday|thursday|friday|saturday|sunday|tomorrow)\b/i.test(sentence))
    return true;
  return false;
}

function cleanBullet(sentence: string): string {
  return sentence.replace(/^[-*•]\s*/, "").trim();
}

export function structureTranscriptHeuristic(
  transcript: string,
  listNames: string[] = [],
  now = new Date(),
): StructuredVoiceNote {
  const trimmed = transcript.trim();
  const sentences = splitSentences(trimmed);
  const actionSentences = sentences.filter(looksLikeAction);
  const narrative = sentences.filter((s) => !looksLikeAction(s));

  const items = (actionSentences.length ? actionSentences : sentences.slice(0, 5)).map((s) => {
    const title = cleanBullet(s).slice(0, 200);
    return {
      title,
      dueAt: parseSpokenDueDate(s)?.toISOString() ?? null,
      selected: true,
    };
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