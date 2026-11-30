import crypto from "node:crypto";

const PREFIX = "sur_";

/** 128-bit unguessable token (16 random bytes, base64url). */
export function generateSurpriseTokenPlain(): string {
  return `${PREFIX}${crypto.randomBytes(16).toString("base64url")}`;
}

export function surpriseTokenLookup(plain: string): string {
  if (!plain.startsWith(PREFIX) || plain.length < PREFIX.length + 16) {
    throw new Error("Invalid surprise token shape");
  }
  return crypto.createHash("sha256").update(plain, "utf8").digest("hex");
}

export function isSurpriseTokenPlain(plain: string): boolean {
  return plain.startsWith(PREFIX) && plain.length >= PREFIX.length + 20;
}