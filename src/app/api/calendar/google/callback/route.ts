import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import {
  encryptGoogleSecret,
  exchangeGoogleCode,
  verifyGoogleOAuthState,
} from "@/lib/calendar/google-oauth";
import { syncCalendarSource } from "@/lib/calendar/sync";
import { getPublicAppUrl } from "@/lib/public-url";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const base = getPublicAppUrl() ?? "";
  const fail = (msg: string) =>
    NextResponse.redirect(`${base}/today?calendarError=${encodeURIComponent(msg)}`);

  if (!code || !state) return fail("Missing OAuth response");
  const userId = verifyGoogleOAuthState(state);
  if (!userId) return fail("Invalid or expired OAuth state");

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, householdId: true },
  });
  if (!user) return fail("User not found");

  try {
    const tokens = await exchangeGoogleCode(code);
    const secretCiphertext = encryptGoogleSecret(tokens);
    const source = await prisma.calendarSource.create({
      data: {
        userId: user.id,
        householdId: user.householdId,
        type: "GOOGLE",
        label: "Google Calendar",
        visibility: "SHARED",
        secretCiphertext,
      },
    });
    await syncCalendarSource(source.id).catch(() => undefined);
  } catch {
    return fail("Could not connect Google Calendar");
  }

  return NextResponse.redirect(`${base}/today?connected=google`);
}