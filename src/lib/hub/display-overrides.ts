import { z } from "zod";
import { prisma } from "@/lib/db";
import { getHubSettings, hubSettingsPatch } from "./settings";

/**
 * What one screen may set for itself, on top of the household's TV hub settings: what it shows and
 * how it looks. Calendars, photos folder, Wi-Fi details and the doorbell connection stay shared.
 */
export const displayOverrides = hubSettingsPatch
  .pick({
    showPhotos: true,
    showWeather: true,
    showCalendar: true,
    showTodos: true,
    showChores: true,
    showShopping: true,
    showDinner: true,
    showWifi: true,
    calendarDays: true,
    calendarWeeks: true,
    calendarTextSize: true,
    layout: true,
    style: true,
    photoSeconds: true,
    photoFit: true,
    photoBreakMinutes: true,
    quietMode: true,
    cameraId: true,
    cameraSize: true,
    doorbellEnabled: true,
    doorbellAlwaysOn: true,
    securityCamEnabled: true,
    presenceEnabled: true,
    presenceIdleMinutes: true,
    screensaverStyle: true,
    screensaverEffect: true,
  })
  .strict();

export type DisplayOverrides = z.infer<typeof displayOverrides>;

/** A screen's saved choices; anything unreadable or no longer allowed is ignored. */
export function readOverrides(json: string | null | undefined): DisplayOverrides {
  try {
    const parsed = displayOverrides.safeParse(JSON.parse(json || "{}"));
    if (parsed.success) return parsed.data;
    // Keep the parts that are still valid (a setting may have been retired since).
    const out: Record<string, unknown> = {};
    const raw = JSON.parse(json || "{}") as Record<string, unknown>;
    for (const [k, v] of Object.entries(raw)) {
      const one = displayOverrides.safeParse({ [k]: v });
      if (one.success) Object.assign(out, one.data);
    }
    return out as DisplayOverrides;
  } catch {
    return {};
  }
}

/** The household's settings with this screen's own choices on top. */
export function withOverrides<T extends object>(settings: T, overrides: DisplayOverrides): T {
  return { ...settings, ...overrides };
}


/** The doorbell was disconnected: no screen keeps it turned on by its own choice. */
export async function turnOffScreenDoorbells(householdId: string, db: Pick<typeof prisma, "hubDisplay"> = prisma) {
  const displays = await db.hubDisplay.findMany({ where: { householdId }, select: { id: true, overrides: true } });
  for (const d of displays) {
    const o = readOverrides(d.overrides);
    if (!o.doorbellEnabled) continue;
    delete o.doorbellEnabled;
    await db.hubDisplay.updateMany({ where: { id: d.id, householdId }, data: { overrides: JSON.stringify(o) } });
  }
}

/** The settings one screen uses: the household's, with that screen's own choices on top. */
export async function getScreenSettings(householdId: string, displayId: string | null) {
  const [settings, display] = await Promise.all([
    getHubSettings(householdId),
    displayId ? prisma.hubDisplay.findFirst({ where: { id: displayId, householdId }, select: { overrides: true } }) : null,
  ]);
  return withOverrides(settings, readOverrides(display?.overrides));
}
