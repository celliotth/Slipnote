import fs from "node:fs/promises";
import path from "node:path";
import { jsonError } from "@/lib/api";
import { requireAdminApi } from "@/lib/auth/admin";
import { BACKUP_NAME, backupDir } from "@/lib/backup/backup";

type Params = { params: Promise<{ name: string }> };

export async function GET(_req: Request, { params }: Params) {
  const auth = await requireAdminApi();
  if (auth.error) return auth.error;
  const { name } = await params;
  if (!BACKUP_NAME.test(name)) return jsonError("Not found", 404);
  try {
    const data = await fs.readFile(path.join(backupDir(), name));
    return new Response(new Uint8Array(data), {
      headers: { "Content-Type": "application/octet-stream", "Content-Disposition": `attachment; filename="${name}"` },
    });
  } catch {
    return jsonError("Not found", 404);
  }
}
