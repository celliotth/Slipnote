import { NextResponse } from "next/server";
import { googleCalendarConfig } from "@/config/google-calendar";
import { requireApiAuth } from "@/lib/auth/guard";
import { createGoogleOAuthState, googleAuthorizeUrl } from "@/lib/calendar/google-oauth";

export async function GET() {
  const auth = await requireApiAuth();
  if ("error" in auth && auth.error) return auth.error;
  if (!googleCalendarConfig.enabled) {
    return NextResponse.json(
      { error: "Google Calendar is not configured on this server" },
      { status: 503 },
    );
  }
  const state = createGoogleOAuthState(auth.session!.userId);
  return NextResponse.redirect(googleAuthorizeUrl(state));
}