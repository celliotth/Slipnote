import { pickDailyQuote, pickDailyVerse, type VerseBundle } from "./daily-pick";
import { fetchOpenMeteoDayForecast, fetchOpenMeteoWeather } from "./weather";
import { logEvent } from "@/lib/log";
import { tonightsDinner } from "@/lib/meals/tonight";

export interface TodaySlipExtras {
  weatherLine: string | null;
  dinner: string | null;
  quote: string | null;
  verse: { ref: string; text: string } | null;
}

export async function buildTodaySlipExtras(input: {
  now: Date;
  householdId: string;
  timeZone: string;
  weatherEnabled: boolean;
  weatherLat: number | null;
  weatherLon: number | null;
  quoteEnabled: boolean;
  verseEnabled: boolean;
  verseBundle: string;
  /** Set when the slip is for another day ("yyyy-MM-dd"): the weather is that day's forecast, with no "now". */
  forecastDate?: string;
  /** A moment inside that other day, for its planned dinner. The quote and verse stay today's. */
  dayRef?: Date;
}): Promise<TodaySlipExtras> {
  let weatherLine: string | null = null;
  if (input.weatherEnabled && input.weatherLat != null && input.weatherLon != null) {
    // The weather is a nice-to-have: if the lookup fails, the slip still prints without it.
    try {
      if (input.forecastDate) {
        const f = await fetchOpenMeteoDayForecast(input.weatherLat, input.weatherLon, input.forecastDate);
        if (f) weatherLine = `${f.summary} · H ${f.highF}° / L ${f.lowF}°`;
      } else {
        const w = await fetchOpenMeteoWeather(input.weatherLat, input.weatherLon);
        if (w) {
          weatherLine = `${w.summary} · now ${w.tempF}°F · H ${w.highF}° / L ${w.lowF}°`;
        }
      }
    } catch {
      logEvent("warn", "weather", "Could not get the weather, printing without it", "check the server's internet connection");
    }
  }
  const quote = input.quoteEnabled ? pickDailyQuote(input.now) : null;
  const verse = input.verseEnabled
    ? pickDailyVerse(input.now, (input.verseBundle === "WEB" ? "WEB" : "KJV") as VerseBundle)
  : null;
  const dinner = await tonightsDinner(input.householdId, input.timeZone, input.dayRef ?? input.now).catch(() => null);
  return { weatherLine, dinner, quote, verse };
}