import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { decryptBuffer, encryptBuffer, isEncrypted } from "./crypto";
import { BACKUP_NAME, listBackups, pruneBackups, readBackupDatabase } from "./backup";

describe("backup encryption", () => {
  it("round-trips and detects a wrong passphrase", () => {
    const data = Buffer.from("hello household");
    const enc = encryptBuffer(data, "correct horse");
    expect(isEncrypted(enc)).toBe(true);
    expect(enc.includes(Buffer.from("hello"))).toBe(false);
    expect(decryptBuffer(enc, "correct horse").toString()).toBe("hello household");
    expect(() => decryptBuffer(enc, "wrong")).toThrow(/Wrong passphrase/);
  });
});

describe("backup files", () => {
  let dir: string;
  beforeEach(async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), "slip-bk-"));
    process.env.SLIPNOTE_BACKUP_DIR = dir;
    process.env.DATABASE_URL = `file:${path.join(dir, "x.db")}`;
    delete process.env.SLIPNOTE_BACKUP_PASSPHRASE;
  });
  afterEach(async () => {
    delete process.env.SLIPNOTE_BACKUP_DIR;
    await fs.rm(dir, { recursive: true, force: true });
  });

  const put = async (name: string, ageMin: number) => {
    const f = path.join(dir, name);
    await fs.writeFile(f, "x");
    const t = new Date(Date.now() - ageMin * 60_000);
    await fs.utimes(f, t, t);
  };

  it("only accepts real backup names", () => {
    expect(BACKUP_NAME.test("slipnote-20261202-031500.db.gz")).toBe(true);
    expect(BACKUP_NAME.test("slipnote-20261202-031500-manual.db.gz.enc")).toBe(true);
    expect(BACKUP_NAME.test("../etc/passwd")).toBe(false);
    expect(BACKUP_NAME.test("slipnote-20261202-031500.db.gz/../../x")).toBe(false);
  });

  it("keeps the newest N and never prunes safety copies", async () => {
    await put("slipnote-20261201-010000.db.gz", 50);
    await put("slipnote-20261201-020000.db.gz", 40);
    await put("slipnote-20261201-030000.db.gz", 30);
    await put("slipnote-20261201-040000-before-restore.db.gz", 60);
    expect(await pruneBackups(2)).toBe(1);
    const names = (await listBackups()).map((b) => b.name);
    expect(names).toContain("slipnote-20261201-040000-before-restore.db.gz");
    expect(names).not.toContain("slipnote-20261201-010000.db.gz");
    expect(names).toHaveLength(3);
  });

  it("refuses a backup that is not a database", async () => {
    await fs.writeFile(path.join(dir, "slipnote-20261201-010000.db.gz"), zlib.gzipSync(Buffer.from("not sqlite")));
    await expect(readBackupDatabase("slipnote-20261201-010000.db.gz")).rejects.toThrow(/not a Slipnote database/);
  });
});
