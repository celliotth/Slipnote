/**
 * Turn an address, city or ZIP code into coordinates for the weather line.
 * Street addresses go to OpenStreetMap's Nominatim; if that finds nothing (or is down) we fall back
 * to Open-Meteo's geocoder, which understands cities and postal codes. Only rounded coordinates and
 * a city-level label are returned, so the street address itself is never stored.
 */

export type GeocodeResult =
  | { ok: true; lat: number; lon: number; label: string }
  | { ok: false; reason: "not_found" | "unreachable" | "too_short" };

type FetchFn = (url: string, init?: { headers?: Record<string, string>; signal?: AbortSignal }) => Promise<{
  ok: boolean;
  json: () => Promise<unknown>;
}>;

const round2 = (n: number) => Math.round(n * 100) / 100;
let lastNominatimCall = 0;

async function politeDelay(): Promise<void> {
  // Nominatim's usage policy allows at most one request per second.
  const wait = lastNominatimCall + 1100 - Date.now();
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  lastNominatimCall = Date.now();
}

interface NominatimHit {
  lat: string;
  lon: string;
  display_name?: string;
  address?: Record<string, string>;
}

function labelFromNominatim(hit: NominatimHit): string {
  const a = hit.address ?? {};
  const place = a.city || a.town || a.village || a.hamlet || a.suburb || a.county || "";
  const parts = [place, a.state].filter(Boolean);
  if (parts.length > 0) return parts.join(", ");
  return a.country || "Selected location";
}

async function viaNominatim(query: string, fetchFn: FetchFn): Promise<GeocodeResult | "error"> {
  try {
    await politeDelay();
    const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&addressdetails=1&q=${encodeURIComponent(query)}`;
    const res = await fetchFn(url, {
      headers: { "User-Agent": "Slipnote/1.0 (self-hosted household app)", "Accept-Language": "en" },
      signal: AbortSignal.timeout(7000),
    });
    if (!res.ok) return "error";
    const hits = (await res.json()) as NominatimHit[];
    const hit = Array.isArray(hits) ? hits[0] : undefined;
    if (!hit) return { ok: false, reason: "not_found" };
    const lat = Number(hit.lat);
    const lon = Number(hit.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return { ok: false, reason: "not_found" };
    return { ok: true, lat: round2(lat), lon: round2(lon), label: labelFromNominatim(hit) };
  } catch {
    return "error";
  }
}

interface OpenMeteoHit {
  name?: string;
  latitude: number;
  longitude: number;
  admin1?: string;
  country?: string;
}

async function viaOpenMeteo(query: string, fetchFn: FetchFn): Promise<GeocodeResult | "error"> {
  try {
    const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(query)}&count=1&language=en&format=json`;
    const res = await fetchFn(url, { signal: AbortSignal.timeout(7000) });
    if (!res.ok) return "error";
    const body = (await res.json()) as { results?: OpenMeteoHit[] };
    const hit = body.results?.[0];
    if (!hit || !Number.isFinite(hit.latitude) || !Number.isFinite(hit.longitude)) {
      return { ok: false, reason: "not_found" };
    }
    const label = [hit.name, hit.admin1 || hit.country].filter(Boolean).join(", ") || "Selected location";
    return { ok: true, lat: round2(hit.latitude), lon: round2(hit.longitude), label };
  } catch {
    return "error";
  }
}

export async function geocodePlace(
  rawQuery: string,
  fetchFn: FetchFn = fetch as unknown as FetchFn,
): Promise<GeocodeResult> {
  const query = rawQuery.trim().slice(0, 200);
  if (query.length < 3) return { ok: false, reason: "too_short" };

  const first = await viaNominatim(query, fetchFn);
  if (first !== "error" && first.ok) return first;

  const second = await viaOpenMeteo(query, fetchFn);
  if (second !== "error" && second.ok) return second;

  // Both answered "nothing found" -> not found; otherwise at least one could not be reached.
  if (first !== "error" && second !== "error") return { ok: false, reason: "not_found" };
  if (first === "error" && second === "error") return { ok: false, reason: "unreachable" };
  return { ok: false, reason: "not_found" };
}
