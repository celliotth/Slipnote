import { pickDailyQuote, pickDailyVerse, type VerseBundle } from "./daily-pick";
import { fetchOpenMeteoWeather } from "./weather";
import { logEvent } from "@/lib/log";

export interface TodaySlipExtras {
  weatherLine: string | null;
  quote: string | null;
  verse: { ref: string; text: string } | null;
}

export async function buildTodaySlipExtras(input: {
  now: Date;
  weatherEnabled: boolean;
  weatherLat: number | null;
  weatherLon: number | null;
  quoteEnabled: boolean;
  verseEnabled: boolean;
  verseBundle: string;
}): Promise<TodaySlipExtras> {
  let weatherLine: string | null = null;
  if (input.weatherEnabled && input.weatherLat != null && input.weatherLon != null) {
    // The weather is a nice-to-have: if the lookup fails, the slip still prints without it.
    try {
      const w = await fetchOpenMeteoWeather(input.weatherLat, input.weatherLon);
      if (w) {
        weatherLine = `${w.summary} · now ${w.tempF}°F · H ${w.highF}° / L ${w.lowF}°`;
      }
    } catch {
      logEvent("warn", "weather", "Could not get the weather, printing without it", "check the server's internet connection");
    }
  }
  const quote = input.quoteEnabled ? pickDailyQuote(input.now) : null;
  const verse = input.verseEnabled
    ? pickDailyVerse(input.now, (input.verseBundle === "WEB" ? "WEB" : "KJV") as VerseBundle)
  : null;
  return { weatherLine, quote, verse };
}