import crypto from "node:crypto";

export function generateCsrfToken(): string {
  return crypto.randomBytes(32).toString("hex");
}

export function verifyCsrf(sessionToken: string | undefined, headerToken: string | null): boolean {
  if (!sessionToken || !headerToken) return false;
  if (sessionToken.length !== headerToken.length) return false;
  try {
    return crypto.timingSafeEqual(
      Buffer.from(sessionToken, "utf8"),
      Buffer.from(headerToken, "utf8"),
    );
  } catch {
    return false;
  }
}