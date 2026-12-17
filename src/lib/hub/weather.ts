/** Fuller forecast for the TV hub, from Open-Meteo (free, no key). */

export interface HubWeather {
  place: string | null;
  now: {
    tempF: number;
    code: number;
    label: string;
    icon: string;
    isDay: boolean;
    feelsLikeF: number | null;
    humidity: number | null;
    windMph: number | null;
    windDir: string | null;
    pressureHpa: number | null;
  };
  today: { highF: number; lowF: number; rainChance: number | null; sunrise: string | null; sunset: string | null };
  hours: { time: string; tempF: number; icon: string; rainChance: number | null }[];
  days: { date: string; highF: number; lowF: number; icon: string; label: string; rainChance: number | null }[];
}

/** WMO weather codes as words and an emoji (emoji render without any icon files on the Pi). */
export function describeWeatherCode(code: number, isDay = true): { label: string; icon: string } {
  if (code === 0) return { label: "Clear", icon: isDay ? "☀️" : "🌙" };
  if (code === 1) return { label: "Mostly clear", icon: isDay ? "🌤️" : "🌙" };
  if (code === 2) return { label: "Partly cloudy", icon: "⛅" };
  if (code === 3) return { label: "Cloudy", icon: "☁️" };
  if (code === 45 || code === 48) return { label: "Fog", icon: "🌫️" };
  if (code >= 51 && code <= 57) return { label: "Drizzle", icon: "🌦️" };
  if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) return { label: "Rain", icon: "🌧️" };
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return { label: "Snow", icon: "🌨️" };
  if (code >= 95) return { label: "Storms", icon: "⛈️" };
  return { label: "—", icon: "🌡️" };
}

interface OpenMeteoResponse {
  current?: {
    temperature_2m?: number;
    weather_code?: number;
    is_day?: number;
    apparent_temperature?: number;
    relative_humidity_2m?: number;
    wind_speed_10m?: number;
    wind_direction_10m?: number;
    surface_pressure?: number;
  };
  hourly?: { time?: string[]; temperature_2m?: number[]; weather_code?: number[]; precipitation_probability?: number[]; is_day?: number[] };
  daily?: {
    time?: string[];
    temperature_2m_max?: number[];
    temperature_2m_min?: number[];
    weather_code?: number[];
    precipitation_probability_max?: number[];
    sunrise?: string[];
    sunset?: string[];
  };
}

/** Compass point for a wind direction in degrees. */
export function compassPoint(deg: number): string {
  const points = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
  return points[Math.round((((deg % 360) + 360) % 360) / 45) % 8]!;
}

/** Turn Open-Meteo's answer into what the hub draws. Exported for tests. */
export function shapeHubWeather(data: OpenMeteoResponse, place: string | null, nowLocalIso: string): HubWeather | null {
  const temp = data.current?.temperature_2m;
  const code = data.current?.weather_code ?? 0;
  const days = data.daily?.time ?? [];
  if (temp == null || days.length === 0) return null;
  const isDay = data.current?.is_day !== 0;
  const nowDesc = describeWeatherCode(code, isDay);

  const hourTimes = data.hourly?.time ?? [];
  // Open-Meteo gives local times like "2026-12-13T14:00"; start at the current hour.
  const currentHour = nowLocalIso.slice(0, 13);
  let first = hourTimes.findIndex((t) => t.slice(0, 13) >= currentHour);
  if (first < 0) first = 0;
  const hours: HubWeather["hours"] = [];
  for (let i = first + 1; i < hourTimes.length && hours.length < 6; i += 2) {
    hours.push({
      time: hourTimes[i]!,
      tempF: Math.round(data.hourly?.temperature_2m?.[i] ?? temp),
      icon: describeWeatherCode(data.hourly?.weather_code?.[i] ?? 0, (data.hourly?.is_day?.[i] ?? 1) !== 0).icon,
      rainChance: data.hourly?.precipitation_probability?.[i] ?? null,
    });
  }

  return {
    place,
    now: {
      tempF: Math.round(temp),
      code,
      label: nowDesc.label,
      icon: nowDesc.icon,
      isDay,
      feelsLikeF: data.current?.apparent_temperature != null ? Math.round(data.current.apparent_temperature) : null,
      humidity: data.current?.relative_humidity_2m != null ? Math.round(data.current.relative_humidity_2m) : null,
      windMph: data.current?.wind_speed_10m != null ? Math.round(data.current.wind_speed_10m) : null,
      windDir: data.current?.wind_direction_10m != null ? compassPoint(data.current.wind_direction_10m) : null,
      pressureHpa: data.current?.surface_pressure != null ? Math.round(data.current.surface_pressure * 10) / 10 : null,
    },
    today: {
      highF: Math.round(data.daily?.temperature_2m_max?.[0] ?? temp),
      lowF: Math.round(data.daily?.temperature_2m_min?.[0] ?? temp),
      rainChance: data.daily?.precipitation_probability_max?.[0] ?? null,
      sunrise: data.daily?.sunrise?.[0] ?? null,
      sunset: data.daily?.sunset?.[0] ?? null,
    },
    hours,
    days: days.slice(0, 14).map((date, i) => {
      const d = describeWeatherCode(data.daily?.weather_code?.[i] ?? 0);
      return {
        date,
        highF: Math.round(data.daily?.temperature_2m_max?.[i] ?? temp),
        lowF: Math.round(data.daily?.temperature_2m_min?.[i] ?? temp),
        icon: d.icon,
        label: d.label,
        rainChance: data.daily?.precipitation_probability_max?.[i] ?? null,
      };
    }),
  };
}

const cache = new Map<string, { at: number; day: string; value: HubWeather | null }>();
const CACHE_MS = 15 * 60_000;

/**
 * The forecast for the TV. Times come back in the household's own time zone (the same clock as
 * `nowLocalIso` and the calendar), so "now", the hourly strip and "today" all line up even when the
 * weather place is somewhere else.
 */
export async function fetchHubWeather(
  lat: number,
  lon: number,
  place: string | null,
  nowLocalIso: string,
  timeZone = "auto",
): Promise<HubWeather | null> {
  const key = `${lat.toFixed(3)},${lon.toFixed(3)},${timeZone}`;
  const hit = cache.get(key);
  // "Today" changes at midnight: a forecast from yesterday is shaped again, not reused.
  if (hit && hit.day === nowLocalIso.slice(0, 10) && Date.now() - hit.at < CACHE_MS && hit.value) {
    return { ...hit.value, place };
  }
  const url = new URL("https://api.open-meteo.com/v1/forecast");
  url.searchParams.set("latitude", String(lat));
  url.searchParams.set("longitude", String(lon));
  url.searchParams.set(
    "current",
    "temperature_2m,weather_code,is_day,apparent_temperature,relative_humidity_2m,wind_speed_10m,wind_direction_10m,surface_pressure",
  );
  url.searchParams.set("wind_speed_unit", "mph");
  url.searchParams.set("hourly", "temperature_2m,weather_code,precipitation_probability,is_day");
  url.searchParams.set("daily", "temperature_2m_max,temperature_2m_min,weather_code,precipitation_probability_max,sunrise,sunset");
  url.searchParams.set("temperature_unit", "fahrenheit");
  url.searchParams.set("timezone", timeZone);
  url.searchParams.set("forecast_days", "14");
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(8000), cache: "no-store" });
    if (!res.ok) return hit?.value ?? null;
    const value = shapeHubWeather((await res.json()) as OpenMeteoResponse, place, nowLocalIso);
    cache.set(key, { at: Date.now(), day: nowLocalIso.slice(0, 10), value });
    return value;
  } catch {
    // Keep showing the last forecast if the internet blips.
    return hit?.value ?? null;
  }
}
