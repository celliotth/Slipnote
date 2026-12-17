import { NextResponse } from "next/server";
import { googleCalendarConfig } from "@/config/google-calendar";
import { requireApiAuth } from "@/lib/auth/guard";
import { createGoogleOAuthState, googleAuthorizeUrl } from "@/lib/calendar/google-oauth";

export async function GET() {
  const auth = await requireApiAuth();
  if ("error" in auth && auth.error) return auth.error;
  if (!googleCalendarConfig.enabled) {
    // No Google sign-in set up on this server: send people to the page that adds a Google calendar by its
    // private iCal link instead of showing a bare JSON error.
    // Relative on purpose: behind Docker or a tunnel req.url can carry the container's own host.
    return new NextResponse(null, { status: 302, headers: { Location: "/tv-hub#add-google" } });
  }
  const state = createGoogleOAuthState(auth.session!.userId);
  return NextResponse.redirect(googleAuthorizeUrl(state));
}