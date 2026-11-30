import { getSession } from "@/lib/auth/session";
import { jsonOk } from "@/lib/api";
import { requireApiAuth } from "@/lib/auth/guard";

export async function POST() {
  const auth = await requireApiAuth(true);
  if ("error" in auth && auth.error) return auth.error;
  const session = await getSession();
  session.destroy();
  return jsonOk({ ok: true });
}