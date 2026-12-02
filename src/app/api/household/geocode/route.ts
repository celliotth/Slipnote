import { z } from "zod";
import { jsonError, jsonOk } from "@/lib/api";
import { requireApiAuth } from "@/lib/auth/guard";
import { geocodePlace } from "@/lib/geocode";
import { logEvent } from "@/lib/log";

const schema = z.object({ query: z.string().min(1).max(200) });

/** Look up a place for the weather line. Nothing is saved here; the settings form saves it. */
export async function POST(req: Request) {
  const auth = await requireApiAuth(true);
  if ("error" in auth && auth.error) return auth.error;
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError("Type an address, city or ZIP code", 400);

  const r = await geocodePlace(parsed.data.query);
  if (r.ok) return jsonOk({ lat: r.lat, lon: r.lon, label: r.label });
  if (r.reason === "too_short") return jsonError("Type an address, city or ZIP code", 400);
  if (r.reason === "unreachable") {
    logEvent("warn", "weather", "Could not reach the address lookup services", "check the server's internet connection");
    return jsonError("Couldn't reach the lookup service. Check that the server has internet access, then try again.", 502);
  }
  return jsonError("Couldn't find that place. Try adding the city and state, or a ZIP code.", 404);
}
