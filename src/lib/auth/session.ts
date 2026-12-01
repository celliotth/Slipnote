import crypto from "node:crypto";
import { getIronSession, type IronSession, type SessionOptions } from "iron-session";
import { cookies } from "next/headers";
import { appConfig } from "@/config/app";

const sessionPassword = crypto
  .createHash("sha256")
  .update(appConfig.sessionSecret)
  .digest("hex");

export interface SessionData {
  userId?: string;
  householdId?: string;
  csrfToken?: string;
}

/**
 * Secure cookies are dropped by browsers on plain http:// (e.g. http://192.168.x.x:43123),
 * which makes login "succeed" but every later request Unauthorized.
 * Override with SLIPNOTE_COOKIE_SECURE=true|false; otherwise cookies are Secure in production
 * only when SLIPNOTE_PUBLIC_URL is https.
 */
function useSecureCookies(): boolean {
  const override = process.env.SLIPNOTE_COOKIE_SECURE?.trim().toLowerCase();
  if (override === "true") return true;
  if (override === "false") return false;
  if (process.env.NODE_ENV !== "production") return false;
  const publicUrl = process.env.SLIPNOTE_PUBLIC_URL?.trim().toLowerCase() ?? "";
  return publicUrl.startsWith("https://");
}

export const sessionOptions: SessionOptions = {
  password: sessionPassword,
  cookieName: "slipnote_session",
  cookieOptions: {
    secure: useSecureCookies(),
    httpOnly: true,
    sameSite: "lax",
    maxAge: 60 * 60 * 24 * 14,
  },
};

export async function getSession(): Promise<IronSession<SessionData>> {
  return getIronSession<SessionData>(await cookies(), sessionOptions);
}

export async function requireSession(): Promise<SessionData & { userId: string; householdId: string }> {
  const session = await getSession();
  if (!session.userId || !session.householdId) {
    throw new Error("UNAUTHORIZED");
  }
  return session as SessionData & { userId: string; householdId: string };
}