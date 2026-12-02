import { jsonOk } from "@/lib/api";
import { requireApiAuth } from "@/lib/auth/guard";

/** Which build is running, so "did the update apply?" has an answer. */
export async function GET() {
  const auth = await requireApiAuth();
  if ("error" in auth && auth.error) return auth.error;
  const sha = process.env.SLIPNOTE_BUILD ?? "dev";
  return jsonOk({ build: sha === "dev" ? "dev" : sha.slice(0, 7) });
}
