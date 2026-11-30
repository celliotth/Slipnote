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

export const sessionOptions: SessionOptions = {
  password: sessionPassword,
  cookieName: "slipnote_session",
  cookieOptions: {
    secure: process.env.NODE_ENV === "production",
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