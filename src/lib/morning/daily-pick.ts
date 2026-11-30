import dailyQuotes from "@/data/daily.json";
import kjv from "@/data/verses-kjv.json";
import web from "@/data/verses-web.json";

function dayOfYear(d: Date): number {
  const start = new Date(d.getFullYear(), 0, 0);
  const diff = d.getTime() - start.getTime();
  return Math.floor(diff / 86_400_000);
}

export function pickDailyQuote(date: Date): string {
  const quotes = dailyQuotes.quotes;
  return quotes[dayOfYear(date) % quotes.length] ?? quotes[0]!;
}

export type VerseBundle = "KJV" | "WEB";

export function pickDailyVerse(date: Date, bundle: VerseBundle): { ref: string; text: string } {
  const verses = bundle === "KJV" ? kjv.verses : web.verses;
  return verses[dayOfYear(date) % verses.length] ?? verses[0]!;
}