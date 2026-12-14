import { z } from "zod";
import { jsonError, jsonOk } from "@/lib/api";
import { requireAdminApi } from "@/lib/auth/admin";
import { claimPairing, makeLimiter } from "@/lib/hub/pairing";

const schema = z.object({ code: z.string().min(1).max(20), name: z.string().trim().min(1).max(60), displayId: z.string().min(1).max(64).optional() });
// Wrong guesses per person; real codes are typed once or twice.
const allow = makeLimiter(15, 10 * 60_000);

/** Connect the screen showing this code to the admin's household (or to one of its screens again). */
export async function POST(req: Request) {
  const auth = await requireAdminApi(true);
  if (auth.error) return auth.error;
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError("Type the code from the TV and a name for the screen", 400);
  if (!allow(auth.session.userId)) return jsonError("Too many tries. Wait a few minutes and check the code on the TV.", 429);
  const r = await claimPairing(auth.session.householdId, parsed.data.code, parsed.data.name, new Date(), parsed.data.displayId);
  if (!r.ok) return jsonError(r.message, r.status);
  return jsonOk({ display: r.display });
}
