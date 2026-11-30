import crypto from "node:crypto";
import bcrypt from "bcryptjs";

const TOKEN_PREFIX = "slip_";

export function generateApiTokenPlain(): string {
  return `${TOKEN_PREFIX}${crypto.randomBytes(24).toString("base64url")}`;
}

export async function hashApiToken(plain: string): Promise<string> {
  return bcrypt.hash(plain, 12);
}

export async function verifyApiToken(plain: string, hash: string): Promise<boolean> {
  if (!plain.startsWith(TOKEN_PREFIX)) return false;
  return bcrypt.compare(plain, hash);
}

export function parseScopes(scopes: string): Set<string> {
  return new Set(
    scopes
      .split(/[,;\s]+/)
      .map((s) => s.trim())
      .filter(Boolean),
  );
}