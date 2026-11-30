import crypto from "node:crypto";
import bcrypt from "bcryptjs";

export function generateGuestTokenPlain(): string {
  return `guest_${crypto.randomBytes(18).toString("base64url")}`;
}

export async function hashGuestToken(plain: string): Promise<string> {
  return bcrypt.hash(plain, 12);
}

export async function verifyGuestToken(plain: string, hash: string): Promise<boolean> {
  return plain.startsWith("guest_") && bcrypt.compare(plain, hash);
}