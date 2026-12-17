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
    calendarTextSize: z.enum(["xs", "small", "medium", "large", "xl"]),
    /** "" = default amber, else "#rrggbb". */
    todayColor: z.union([z.literal(""), z.string().regex(/^#[0-9a-fA-F]{6}$/)]),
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
    /** "" (none), "custom" (cameraUrl) or a cam id from the list. Checked in the route. */
    cameraId: z.string().max(40),
    cameraUrl: z.string().trim().max(500),
    cameraSize: z.enum(["small", "medium", "large"]),
    doorbellEnabled: z.boolean(),
    doorbellAlwaysOn: z.boolean(),
    doorbellAlerts: z.string().regex(/^((ring|person|motion)(,(ring|person|motion)){0,2})?$/),
    securityCamEnabled: z.boolean(),
    securityCamName: z.string().trim().min(1).max(40),
    /** Checked and cleaned in the route (a login written into it is moved to user/password). */
    securityCamUrl: z.string().trim().max(500),
    securityCamUser: z.string().max(100),
    /** Write-only: stored encrypted, never returned. "" clears it. */
    securityCamPassword: z.string().max(200),
    presenceEnabled: z.boolean(),
    presenceIdleMinutes: z.number().int().min(1).max(240),
    screensaverStyle: z.enum(["pile", "photos", "scenery"]),
    screensaverEffect: z.enum(["pan", "fade"]),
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

