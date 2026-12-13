import { jsonError, jsonOk } from "@/lib/api";
import { requireApiAuth } from "@/lib/auth/guard";
import { deleteUploadedHubPhoto } from "@/lib/hub/photos";

type Params = { params: Promise<{ id: string }> };

export async function DELETE(_req: Request, { params }: Params) {
  const auth = await requireApiAuth(true);
  if ("error" in auth && auth.error) return auth.error;
  const { id } = await params;
  const ok = await deleteUploadedHubPhoto(auth.session!.householdId, id);
  return ok ? jsonOk({ ok: true }) : jsonError("Not found", 404);
}
