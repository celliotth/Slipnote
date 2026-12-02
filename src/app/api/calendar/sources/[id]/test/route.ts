import { jsonError, jsonOk } from "@/lib/api";
import { requireApiAuth } from "@/lib/auth/guard";
import { testCalendarSource } from "@/lib/calendar/sync";

type Params = { params: Promise<{ id: string }> };

/** Download this calendar now, store what it holds, and report what happened. */
export async function POST(_req: Request, { params }: Params) {
  const auth = await requireApiAuth(true);
  if ("error" in auth && auth.error) return auth.error;
  const { id } = await params;
  const result = await testCalendarSource(id, auth.session!.userId);
  if (!result) return jsonError("Not found", 404);
  return jsonOk(result);
}
