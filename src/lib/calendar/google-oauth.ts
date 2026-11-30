import crypto from "node:crypto";
import { googleCalendarConfig } from "@/config/google-calendar";
import { encryptAtRest } from "@/lib/crypto/secrets";
import type { GoogleTokenSecret } from "./types";

const STATE_TTL_MS = 10 * 60_000;

function signingSecret(): string {
  const s = process.env.SLIPNOTE_SESSION_SECRET?.trim();
  if (!s) throw new Error("Session secret required for OAuth state");
  return s;
}

export function createGoogleOAuthState(userId: string): string {
  const payload = Buffer.from(
    JSON.stringify({ userId, exp: Date.now() + STATE_TTL_MS }),
    "utf8",
  ).toString("base64url");
  const sig = crypto.createHmac("sha256", signingSecret()).update(payload).digest("base64url");
  return `${payload}.${sig}`;
}

export function verifyGoogleOAuthState(state: string): string | null {
  const [payload, sig] = state.split(".");
  if (!payload || !sig) return null;
  const expected = crypto.createHmac("sha256", signingSecret()).update(payload).digest("base64url");
  if (sig !== expected) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as {
      userId: string;
      exp: number;
    };
    if (Date.now() > data.exp) return null;
    return data.userId;
  } catch {
    return null;
  }
}

export function googleAuthorizeUrl(state: string): string {
  const params = new URLSearchParams({
    client_id: googleCalendarConfig.clientId,
    redirect_uri: googleCalendarConfig.redirectUri,
    response_type: "code",
    scope: googleCalendarConfig.scopes.join(" "),
    access_type: "offline",
    prompt: "consent",
    state,
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
}

export async function exchangeGoogleCode(code: string): Promise<GoogleTokenSecret> {
  const body = new URLSearchParams({
    code,
    client_id: googleCalendarConfig.clientId,
    client_secret: googleCalendarConfig.clientSecret,
    redirect_uri: googleCalendarConfig.redirectUri,
    grant_type: "authorization_code",
  });
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });
  const data = (await res.json().catch(() => ({}))) as {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
    error?: string;
  };
  if (!res.ok || !data.access_token || !data.refresh_token) {
    throw new Error(data.error ?? "Google token exchange failed");
  }
  const expiryDate = Date.now() + (data.expires_in ?? 3600) * 1000;
  return {
    accessToken: data.access_token,
    refreshToken: data.refresh_token,
    expiryDate,
    calendarId: "primary",
  };
}

export function encryptGoogleSecret(secret: GoogleTokenSecret): string {
  return encryptAtRest(JSON.stringify(secret));
}

export async function refreshGoogleAccessToken(secret: GoogleTokenSecret): Promise<GoogleTokenSecret> {
  if (secret.expiryDate > Date.now() + 60_000) return secret;
  const body = new URLSearchParams({
    client_id: googleCalendarConfig.clientId,
    client_secret: googleCalendarConfig.clientSecret,
    refresh_token: secret.refreshToken,
    grant_type: "refresh_token",
  });
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });
  const data = (await res.json().catch(() => ({}))) as {
    access_token?: string;
    expires_in?: number;
    error?: string;
  };
  if (!res.ok || !data.access_token) {
    throw new Error(data.error ?? "Google refresh failed");
  }
  return {
    ...secret,
    accessToken: data.access_token,
    expiryDate: Date.now() + (data.expires_in ?? 3600) * 1000,
  };
}