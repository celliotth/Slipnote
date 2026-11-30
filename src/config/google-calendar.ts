import { getPublicAppUrl } from "@/lib/public-url";

export const googleCalendarConfig = {
  get clientId() {
    return process.env.SLIPNOTE_GOOGLE_CLIENT_ID?.trim() ?? "";
  },
  get clientSecret() {
    return process.env.SLIPNOTE_GOOGLE_CLIENT_SECRET?.trim() ?? "";
  },
  get redirectUri() {
    const explicit = process.env.SLIPNOTE_GOOGLE_REDIRECT_URI?.trim();
    if (explicit) return explicit;
    const base = getPublicAppUrl();
    return base ? `${base.replace(/\/$/, "")}/api/calendar/google/callback` : "";
  },
  scopes: ["https://www.googleapis.com/auth/calendar.readonly"],
  get enabled() {
    return Boolean(this.clientId && this.clientSecret && this.redirectUri);
  },
};