import { createHash } from "node:crypto";
import { z } from "zod";
import { jsonError, jsonOk } from "@/lib/api";
import { checkPairing, makeLimiter, startPairing } from "@/lib/hub/pairing";

const schema = z.object({ secret: z.string().min(1).max(100).optional() });
// New codes: a screen needs one every 30 minutes at most, so this leaves room for several screens.
const allowStart = makeLimiter(30, 60 * 60_000);
// Checks: a waiting screen asks every few seconds. Each screen (each secret) has its own allowance,
// because screens on the home network often share one address; the address limit only stops abuse.
const allowCheck = makeLimiter(1500, 60 * 60_000);
const allowCheckFromAddress = makeLimiter(20_000, 60 * 60_000, 1000);

function clientKey(req: Request): string {
  return req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("x-real-ip") || "local";
}

/**
 * Pairing for a screen that isn't connected yet. No sign-in.
 * - `{}` makes a new code and a secret only this screen gets.
 * - `{ secret }` says whether an admin has typed that screen's code; once they have, it returns the
 *   screen's own link secret, once.
 */
export async function POST(req: Request) {
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError("Bad request", 400);
  const key = clientKey(req);
  const { secret } = parsed.data;
  if (secret) {
    const session = createHash("sha256").update(secret).digest("hex").slice(0, 32);
    if (!allowCheckFromAddress(key) || !allowCheck(session)) return jsonError("Too many tries from this screen. Wait a few minutes.", 429);
    const r = await checkPairing(secret);
    if (r.state === "waiting") return jsonOk({ state: "waiting", code: r.code, expiresAt: r.expiresAt.toISOString() });
    return jsonOk(r);
  }
  if (!allowStart(key)) return jsonError("Too many new codes from this address. Wait a few minutes.", 429);
  const r = await startPairing();
  if (!r.ok) return jsonError(r.message, 503);
  return jsonOk({ state: "waiting", secret: r.secret, code: r.code, expiresAt: r.expiresAt.toISOString() });
}
