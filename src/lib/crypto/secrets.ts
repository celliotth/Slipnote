import crypto from "node:crypto";

const ALGO = "aes-256-gcm";

function calendarKey(): Buffer {
  const raw =
    process.env.SLIPNOTE_CALENDAR_SECRET?.trim() ||
    process.env.SLIPNOTE_SESSION_SECRET?.trim() ||
  "";
  if (!raw || raw.length < 16) {
    throw new Error("Calendar encryption requires SLIPNOTE_CALENDAR_SECRET or SLIPNOTE_SESSION_SECRET");
  }
  return crypto.createHash("sha256").update(raw, "utf8").digest();
}

/** Encrypt calendar tokens / ICS URLs — never log return value or input. */
export function encryptAtRest(plaintext: string): string {
  const key = calendarKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv(ALGO, key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([iv, tag, encrypted]).toString("base64url");
}

export function decryptAtRest(ciphertext: string): string {
  const key = calendarKey();
  const buf = Buffer.from(ciphertext, "base64url");
  const iv = buf.subarray(0, 12);
  const tag = buf.subarray(12, 28);
  const data = buf.subarray(28);
  const decipher = crypto.createDecipheriv(ALGO, key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(data), decipher.final()]).toString("utf8");
}