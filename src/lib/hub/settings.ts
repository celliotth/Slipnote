import { z } from "zod";
import { prisma } from "@/lib/db";

const hm = z.string().regex(/^([01]?\d|2[0-3]):[0-5]\d$/);

/** What an admin may change on the TV hub settings page. */
export const hubSettingsPatch = z
  .object({
    showPhotos: z.boolean(),
    showWeather: z.boolean(),
    showCalendar: z.boolean(),
    showTodos: z.boolean(),
    showChores: z.boolean(),
    showShopping: z.boolean(),
    showDinner: z.boolean(),
    schoolMenuUrl: z.string().trim().max(300),
    schoolMeals: z.string().regex(/^((breakfast|lunch)(,(breakfast|lunch))?)?$/),
    showWifi: z.boolean(),
    wifiSsid: z.string().trim().max(32),
    /** Write-only: stored encrypted, never returned. "" clears it. */
    wifiPassword: z.string().max(63),
    wifiSecurity: z.enum(["WPA", "WEP", "nopass"]),
    wifiHidden: z.boolean(),
    calendarDays: z.number().int().min(1).max(14),
    calendarWeeks: z.number().int().min(1).max(6),
    layout: z.enum(["auto", "portrait", "landscape"]),
    style: z.enum(["classic", "agenda", "frame"]),
    photoSeconds: z.number().int().min(5).max(600),
    driveFolderUrl: z.string().max(500),
    photoFit: z.enum(["cover", "contain"]),
    pixelShift: z.boolean(),
    swapHours: z.number().int().min(0).max(24),
    photoBreakMinutes: z.number().int().min(0).max(30),
    quietStart: hm,
    quietEnd: hm,
    quietMode: z.enum(["clock", "black"]),
  })
  .partial();

export async function getHubSettings(householdId: string) {
  return prisma.hubSettings.upsert({
    where: { householdId },
    create: { householdId },
    update: {},
  });
}

export type HubSettingsRow = Awaited<ReturnType<typeof getHubSettings>>;
