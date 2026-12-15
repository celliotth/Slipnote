import crypto from "node:crypto";
import { getIronSession, type IronSession, type SessionOptions } from "iron-session";
import { cookies, headers } from "next/headers";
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
 * which makes login "succeed" but every later request Unauthorized. So the cookie is Secure only
 * when this request came in over https (directly, or through a proxy or tunnel that says so in
 * X-Forwarded-Proto). That way the same server works at home on http and outside on https.
 * Override with SLIPNOTE_COOKIE_SECURE=true|false.
 */
export function secureCookieFor(forwardedProto: string | null, host: string | null): boolean {
  const override = process.env.SLIPNOTE_COOKIE_SECURE?.trim().toLowerCase();
  if (override === "true") return true;
  if (override === "false") return false;
  if (process.env.NODE_ENV !== "production") return false;
  const proto = forwardedProto?.split(",")[0]?.trim().toLowerCase();
  if (proto) return proto === "https";
  // No proxy in front: Secure only when this is the https public address itself.
  const publicUrl = process.env.SLIPNOTE_PUBLIC_URL?.trim() ?? "";
  try {
    const u = new URL(publicUrl);
    return u.protocol === "https:" && Boolean(host) && u.host.toLowerCase() === host!.toLowerCase();
  } catch {
    return false;
  }
}

export const sessionOptions: SessionOptions = {
  password: sessionPassword,
  cookieName: "slipnote_session",
  cookieOptions: {
    secure: false,
    httpOnly: true,
    sameSite: "lax",
    maxAge: 60 * 60 * 24 * 14,
  },
};

export async function getSession(): Promise<IronSession<SessionData>> {
  const h = await headers();
  const secure = secureCookieFor(h.get("x-forwarded-proto"), h.get("host"));
  return getIronSession<SessionData>(await cookies(), { ...sessionOptions, cookieOptions: { ...sessionOptions.cookieOptions, secure } });
}

export async function requireSession(): Promise<SessionData & { userId: string; householdId: string }> {
  const session = await getSession();
  if (!session.userId || !session.householdId) {
    throw new Error("UNAUTHORIZED");
  }
  return session as SessionData & { userId: string; householdId: string };
}