import { jsonError, jsonOk } from "@/lib/api";
import { requireAdminApi } from "@/lib/auth/admin";
import { backupDir, backupSettings, createBackup, isSqlite, listBackups, restorePending } from "@/lib/backup/backup";

export async function GET() {
  const auth = await requireAdminApi();
  if (auth.error) return auth.error;
  const s = backupSettings();
  return jsonOk({
    supported: isSqlite(),
    folder: backupDir(),
    enabled: s.enabled,
    everyHours: s.everyHours,
    keep: s.keep,
    encrypted: Boolean(s.passphrase),
    restorePending: await restorePending(),
    backups: await listBackups(),
  });
}

export async function POST() {
  const auth = await requireAdminApi(true);
  if (auth.error) return auth.error;
  try {
    const backup = await createBackup("manual");
    return jsonOk({ backup });
  } catch (e) {
    return jsonError(e instanceof Error ? e.message : "Backup failed", 500);
  }
}
