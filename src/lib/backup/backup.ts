import fs from "node:fs/promises";
import path from "node:path";
import zlib from "node:zlib";
import { promisify } from "node:util";
import { prisma } from "@/lib/db";
import { logEvent } from "@/lib/log";
import { decryptBuffer, encryptBuffer, isEncrypted } from "./crypto";

const gzip = promisify(zlib.gzip);
const gunzip = promisify(zlib.gunzip);

export const BACKUP_NAME = /^slipnote-\d{8}-\d{6}(?:-[a-z-]+)?\.db\.gz(?:\.enc)?$/;
const SQLITE_HEADER = "SQLite format 3\0";

export function backupSettings() {
  return {
    keep: Math.max(1, Number(process.env.SLIPNOTE_BACKUP_KEEP ?? "20") || 20),
    everyHours: Math.max(1, Number(process.env.SLIPNOTE_BACKUP_INTERVAL_HOURS ?? "6") || 6),
    enabled: process.env.SLIPNOTE_BACKUP_ENABLED !== "false",
    passphrase: process.env.SLIPNOTE_BACKUP_PASSPHRASE ?? "",
  };
}

export function isSqlite(): boolean {
  return process.env.SLIPNOTE_DB === "sqlite" || (process.env.DATABASE_URL ?? "").startsWith("file:");
}

export function dbFilePath(): string {
  const url = process.env.DATABASE_URL ?? "";
  return path.resolve(url.replace(/^file:/, "").split("?")[0]!);
}

export function backupDir(): string {
  return process.env.SLIPNOTE_BACKUP_DIR || path.join(path.dirname(dbFilePath()), "backups");
}

export function pendingRestorePath(): string {
  return path.join(path.dirname(dbFilePath()), "restore-pending.db");
}

const stamp = (d: Date) =>
  `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, "0")}${String(d.getUTCDate()).padStart(2, "0")}-` +
  `${String(d.getUTCHours()).padStart(2, "0")}${String(d.getUTCMinutes()).padStart(2, "0")}${String(d.getUTCSeconds()).padStart(2, "0")}`;

export interface BackupInfo {
  name: string;
  bytes: number;
  createdAt: string;
  encrypted: boolean;
  kind: "scheduled" | "manual" | "before-restore";
}

function kindOf(name: string): BackupInfo["kind"] {
  if (name.includes("-before-restore")) return "before-restore";
  if (name.includes("-manual")) return "manual";
  return "scheduled";
}

export async function listBackups(): Promise<BackupInfo[]> {
  let names: string[];
  try {
    names = await fs.readdir(backupDir());
  } catch {
    return [];
  }
  const out: BackupInfo[] = [];
  for (const name of names.filter((n) => BACKUP_NAME.test(n))) {
    const st = await fs.stat(path.join(backupDir(), name));
    out.push({ name, bytes: st.size, createdAt: st.mtime.toISOString(), encrypted: name.endsWith(".enc"), kind: kindOf(name) });
  }
  return out.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/** Keep the newest `keep` automatic and manual backups. Safety copies made before a restore are never pruned. */
export async function pruneBackups(keep = backupSettings().keep): Promise<number> {
  const all = (await listBackups()).filter((b) => b.kind !== "before-restore");
  let removed = 0;
  for (const old of all.slice(keep)) {
    await fs.unlink(path.join(backupDir(), old.name)).catch(() => undefined);
    removed++;
  }
  return removed;
}

/** A consistent copy of the live database (safe while the app is running), compressed and, with a passphrase, encrypted. */
export async function createBackup(kind: BackupInfo["kind"] = "scheduled", now = new Date()): Promise<BackupInfo> {
  if (!isSqlite()) throw new Error("Backups from inside Slipnote are for the single-container install (SQLite).");
  const dir = backupDir();
  await fs.mkdir(dir, { recursive: true });
  const tmp = path.join(dir, `.tmp-${process.pid}-${Date.now()}.db`);
  try {
    await prisma.$executeRawUnsafe(`VACUUM INTO '${tmp.replace(/'/g, "''")}'`);
    const raw = await fs.readFile(tmp);
    const packed = await gzip(raw);
    const { passphrase, keep } = backupSettings();
    const data = passphrase ? encryptBuffer(packed, passphrase) : packed;
    const suffix = kind === "scheduled" ? "" : `-${kind}`;
    const name = `slipnote-${stamp(now)}${suffix}.db.gz${passphrase ? ".enc" : ""}`;
    const file = path.join(dir, name);
    await fs.writeFile(file, data, { mode: 0o600 });
    const st = await fs.stat(file);
    if (kind !== "before-restore") await pruneBackups(keep);
    logEvent("info", "backup", `Backed up the database (${kind})`, `${name}, ${Math.round(st.size / 1024)} KB${passphrase ? ", encrypted" : ", NOT encrypted"}`);
    return { name, bytes: st.size, createdAt: st.mtime.toISOString(), encrypted: Boolean(passphrase), kind };
  } finally {
    await fs.unlink(tmp).catch(() => undefined);
  }
}

/** Decode a backup file to a raw SQLite database, checking it really is one. */
export async function readBackupDatabase(name: string): Promise<Buffer> {
  if (!BACKUP_NAME.test(name)) throw new Error("Not a backup file");
  const data = await fs.readFile(path.join(backupDir(), name));
  let packed: Buffer = data;
  if (isEncrypted(data)) {
    const { passphrase } = backupSettings();
    if (!passphrase) throw new Error("This backup is encrypted. Set the backup passphrase on the container first.");
    packed = decryptBuffer(data, passphrase);
  }
  const raw = await gunzip(packed);
  if (raw.subarray(0, SQLITE_HEADER.length).toString("latin1") !== SQLITE_HEADER) throw new Error("This file is not a Slipnote database");
  return raw;
}

/**
 * Stage a restore. The live database cannot be swapped safely while the app is using it, so the chosen backup is
 * checked and put aside; the container swaps it in when it next starts. A safety backup of the current data is made first.
 */
export async function stageRestore(name: string): Promise<{ safetyBackup: string }> {
  const raw = await readBackupDatabase(name);
  const safety = await createBackup("before-restore");
  const pending = pendingRestorePath();
  await fs.writeFile(`${pending}.part`, raw, { mode: 0o600 });
  await fs.rename(`${pending}.part`, pending);
  logEvent("warn", "backup", `Restore of ${name} is ready`, "it is applied when the container restarts");
  return { safetyBackup: safety.name };
}

export async function restorePending(): Promise<boolean> {
  try {
    await fs.access(pendingRestorePath());
    return true;
  } catch {
    return false;
  }
}

/** Called by the worker: make a backup when the newest one is older than the interval. */
export async function runScheduledBackup(now = new Date()): Promise<boolean> {
  const { enabled, everyHours } = backupSettings();
  if (!enabled || !isSqlite()) return false;
  const newest = (await listBackups()).find((b) => b.kind !== "before-restore");
  if (newest && now.getTime() - new Date(newest.createdAt).getTime() < everyHours * 3_600_000) return false;
  try {
    await createBackup("scheduled", now);
    return true;
  } catch (err) {
    logEvent("error", "backup", "The scheduled backup failed", err instanceof Error ? err.message : String(err));
    return false;
  }
}
