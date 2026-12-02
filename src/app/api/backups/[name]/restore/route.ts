import { z } from "zod";
import { jsonError, jsonOk } from "@/lib/api";
import { requireAdminApi } from "@/lib/auth/admin";
import { BACKUP_NAME, stageRestore } from "@/lib/backup/backup";

type Params = { params: Promise<{ name: string }> };

export async function POST(req: Request, { params }: Params) {
  const auth = await requireAdminApi(true);
  if (auth.error) return auth.error;
  const { name } = await params;
  if (!BACKUP_NAME.test(name)) return jsonError("Not found", 404);
  const body = z.object({ confirm: z.literal(true) }).safeParse(await req.json().catch(() => null));
  if (!body.success) return jsonError("Confirm the restore first", 400);
  try {
    const { safetyBackup } = await stageRestore(name);
    return jsonOk({ staged: true, safetyBackup });
  } catch (e) {
    return jsonError(e instanceof Error ? e.message : "Restore failed", 400);
  }
}
