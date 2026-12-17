export interface MorningWeather {
  summary: string;
  tempF: number;
  highF: number;
  lowF: number;
}

export async function fetchOpenMeteoWeather(
  lat: number,
  lon: number,
): Promise<MorningWeather | null> {
  const url = new URL("https://api.open-meteo.com/v1/forecast");
  url.searchParams.set("latitude", String(lat));
  url.searchParams.set("longitude", String(lon));
  url.searchParams.set("current", "temperature_2m,weather_code");
  url.searchParams.set("daily", "temperature_2m_max,temperature_2m_min,weather_code");
  url.searchParams.set("temperature_unit", "fahrenheit");
  url.searchParams.set("timezone", "auto");
  url.searchParams.set("forecast_days", "1");

  const res = await fetch(url, { next: { revalidate: 1800 }, signal: AbortSignal.timeout(6000) } as RequestInit);
  if (!res.ok) return null;
  const data = (await res.json()) as {
    current?: { temperature_2m?: number; weather_code?: number };
    daily?: { temperature_2m_max?: number[]; temperature_2m_min?: number[] };
  };
  const temp = data.current?.temperature_2m;
  const high = data.daily?.temperature_2m_max?.[0];
  const low = data.daily?.temperature_2m_min?.[0];
  if (temp == null || high == null || low == null) return null;
  const code = data.current?.weather_code ?? 0;
  return {
    summary: weatherCodeLabel(code),
    tempF: Math.round(temp),
    highF: Math.round(high),
    lowF: Math.round(low),
  };
}

/** The forecast for one future day ("yyyy-MM-dd", up to ~16 days out): summary plus high and low. */
export async function fetchOpenMeteoDayForecast(
  lat: number,
  lon: number,
  date: string,
): Promise<{ summary: string; highF: number; lowF: number } | null> {
  const url = new URL("https://api.open-meteo.com/v1/forecast");
  url.searchParams.set("latitude", String(lat));
  url.searchParams.set("longitude", String(lon));
  url.searchParams.set("daily", "temperature_2m_max,temperature_2m_min,weather_code");
  url.searchParams.set("temperature_unit", "fahrenheit");
  url.searchParams.set("timezone", "auto");
  url.searchParams.set("start_date", date);
  url.searchParams.set("end_date", date);

  const res = await fetch(url, { next: { revalidate: 1800 }, signal: AbortSignal.timeout(6000) } as RequestInit);
  if (!res.ok) return null;
  const data = (await res.json()) as {
    daily?: { temperature_2m_max?: number[]; temperature_2m_min?: number[]; weather_code?: number[] };
  };
  const high = data.daily?.temperature_2m_max?.[0];
  const low = data.daily?.temperature_2m_min?.[0];
  if (high == null || low == null) return null;
  return { summary: weatherCodeLabel(data.daily?.weather_code?.[0] ?? 0), highF: Math.round(high), lowF: Math.round(low) };
}

function weatherCodeLabel(code: number): string {
  if (code === 0) return "Clear";
  if (code <= 3) return "Partly cloudy";
  if (code <= 48) return "Foggy";
  if (code <= 67) return "Rain";
  if (code <= 77) return "Snow";
  if (code <= 82) return "Showers";
  return "Stormy";
}