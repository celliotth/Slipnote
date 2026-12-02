import { prisma } from "@/lib/db";
import { jsonOk } from "@/lib/api";
import { requireApiAuth } from "@/lib/auth/guard";
import { getPublicAppUrl } from "@/lib/public-url";
import { pushConfig } from "@/config/push";
import { resolveVoice } from "@/lib/voice/settings";

/** What an admin still has to set up. The "secure connection" item is finished by the browser, which knows if it is on https. */
export async function GET() {
  const auth = await requireApiAuth();
  if ("error" in auth && auth.error) return auth.error;
  const householdId = auth.session!.householdId;
  const [household, printers, people, calendars, myPush] = await Promise.all([
    prisma.household.findUniqueOrThrow({
      where: { id: householdId },
      select: { dailyPrintEnabled: true, weatherEnabled: true, weatherLat: true },
    }),
    prisma.printer.count({ where: { householdId, enabled: true } }),
    prisma.user.count({ where: { householdId } }),
    prisma.calendarSource.count({ where: { householdId } }),
    prisma.pushSubscription.count({ where: { userId: auth.session!.userId } }),
  ]);
  const publicUrl = getPublicAppUrl();
  const voice = await resolveVoice(householdId);
  return jsonOk({
    items: [
      { id: "printer", done: printers > 0, title: "Add your receipt printer", href: "/settings", hint: "Settings, then Printers" },
      { id: "people", done: people > 1, title: "Add your family", href: "/people", hint: "Give each person their own sign-in" },
      { id: "calendar", done: calendars > 0, title: "Connect a calendar", href: "/today", hint: "Paste a calendar link so events show up" },
      { id: "daily", done: household.dailyPrintEnabled, title: "Turn on the daily slip", href: "/settings", hint: "Prints each morning on its own" },
      { id: "weather", done: household.weatherEnabled && household.weatherLat != null, title: "Add the weather", href: "/settings", hint: "Shows on the morning slip" },
      {
        id: "secure",
        done: Boolean(publicUrl?.startsWith("https://")),
        clientCheck: true,
        title: "Use a secure address (https)",
        href: "/diagnostics#secure",
        hint: "Needed for the microphone button and phone notifications",
      },
      ...(pushConfig.enabled
        ? [{ id: "notify", done: myPush > 0, title: "Turn on notifications on your phone", href: "/settings", hint: "So you hear when someone gives you a to-do" }]
        : []),
      {
        id: "voice",
        done: voice.transcribe.enabled,
        title: "Set up voice notes (optional)",
        href: "/diagnostics#voice",
        hint: "Add a speech-to-text and AI key, right in the app",
        optional: true,
      },
    ],
  });
}
