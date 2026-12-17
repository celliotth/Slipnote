import { DateTime } from "luxon";
import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api";
import { hubViewer } from "@/lib/hub/auth";
import { getScreenSettings } from "@/lib/hub/display-overrides";
import { hubCalendarDays } from "@/lib/hub/calendar";
import { fetchHubWeather } from "@/lib/hub/weather";
import { listHubPhotos } from "@/lib/hub/photos";
import { choreDueToday } from "@/lib/kids/schedule";
import { zonedDayRange } from "@/lib/calendar/local-day";
import { decryptAtRest } from "@/lib/crypto/secrets";
import { dinnersByDate } from "@/lib/meals/tonight";
import { fetchSchoolMenu, mealViewerSchool } from "@/lib/hub/school-menu";
import { wifiPayload, wifiQrSvg } from "@/lib/hub/wifi";
import { chosenCam, resolveCamQuick } from "@/lib/hub/cams";
import { getNest } from "@/lib/hub/nest";

/** Everything the TV hub draws, in one request. Screens poll this every minute. */
export async function GET(req: Request) {
  const viewer = await hubViewer(req);
  if (!viewer) return jsonError("This screen isn't paired. Add it in SlipNote: Settings, TV hub.", 401);
  const { householdId } = viewer;
  const now = new Date();
  const [household, settings] = await Promise.all([
    prisma.household.findUniqueOrThrow({
      where: { id: householdId },
      select: { name: true, timeZone: true, weatherEnabled: true, weatherLat: true, weatherLon: true, weatherPlace: true },
    }),
    getScreenSettings(householdId, viewer.displayId),
  ]);
  const tz = household.timeZone;
  // The screen's size, for the settings preview (kept only when it changes).
  const url = new URL(req.url);
  const w = Number(url.searchParams.get("w"));
  const h = Number(url.searchParams.get("h"));
  if (viewer.displayId && Number.isInteger(w) && Number.isInteger(h) && w >= 200 && h >= 200 && w <= 10000 && h <= 10000) {
    await prisma.hubDisplay
      .updateMany({
        where: { id: viewer.displayId, householdId, OR: [{ screenW: null }, { screenH: null }, { screenW: { not: w } }, { screenH: { not: h } }] },
        data: { screenW: w, screenH: h },
      })
      .catch(() => undefined);
  }
  const localIso = DateTime.fromJSDate(now, { zone: tz }).toFormat("yyyy-MM-dd'T'HH:mm");

  const [calendar, month, weather, todos, chores, photos, shopping] = await Promise.all([
    settings.showCalendar ? hubCalendarDays(householdId, tz, settings.calendarDays, now) : null,
    // Portrait screens show whole weeks, from this week's Sunday.
    settings.showCalendar ? hubCalendarDays(householdId, tz, settings.calendarWeeks * 7, now, { fromWeekStart: true }) : null,
    settings.showWeather && household.weatherLat != null && household.weatherLon != null
      ? fetchHubWeather(household.weatherLat, household.weatherLon, household.weatherPlace, localIso, tz)
      : null,
    settings.showTodos ? hubTodos(householdId, tz, now) : [],
    settings.showChores ? hubChores(householdId, tz, now) : [],
    settings.showPhotos ? listHubPhotos(householdId, settings.driveFolderUrl) : null,
    settings.showShopping
      ? prisma.todoItem.findMany({
          where: { list: { householdId, visibility: "SHARED", kind: "SHOPPING" }, status: { not: "DONE" } },
          select: { id: true, title: true },
          orderBy: { createdAt: "asc" },
          take: 8,
        })
      : [],
  ]);

  // Extras on each day: the school menu and the planned dinner.
  const allDays = [...(calendar?.days ?? []), ...(month?.days ?? [])];
  const dates = [...new Set(allDays.map((d) => d.date))].sort();
  const school = mealViewerSchool(settings.schoolMenuUrl);
  const meals = settings.schoolMeals.split(",").filter(Boolean);
  const [schoolMenu, dinners] = await Promise.all([
    school && meals.length && dates.length
      ? fetchSchoolMenu(school, dates[0]!, dates[dates.length - 1]!, meals)
      : null,
    settings.showDinner && dates.length ? dinnersByDate(householdId, dates) : null,
  ]);
  for (const d of allDays) {
    const fromSchool = schoolMenu?.menu.get(d.date);
    if (fromSchool?.length) d.schoolMeals = fromSchool;
    d.dinner = dinners?.get(d.date) ?? null;
  }

  // Guest Wi-Fi: only the QR picture and the network name go to the screen.
  let wifi: { ssid: string; svg: string } | null = null;
  if (settings.showWifi && settings.wifiSsid) {
    try {
      const password = settings.wifiSecretCiphertext ? decryptAtRest(settings.wifiSecretCiphertext) : "";
      if (password || settings.wifiSecurity === "nopass") {
        wifi = {
          ssid: settings.wifiSsid,
          svg: await wifiQrSvg(wifiPayload(settings.wifiSsid, password, settings.wifiSecurity, settings.wifiHidden)),
        };
      }
    } catch {
      wifi = null;
    }
  }

  // Live cam: the server finds the cam's current stream (cached for hours); the screen just embeds it.
  const cam = chosenCam(settings.cameraId, settings.cameraUrl);
  const camResult = cam ? await resolveCamQuick(cam.key, cam.src) : null;
  const camera = cam && camResult?.ok ? { name: cam.name, embedUrl: camResult.embedUrl } : null;

  // Doorbell: only whether to show it; events and video come from their own routes.
  let doorbell: { label: string; alwaysOn: boolean; live: boolean; alerts: string[] } | null = null;
  if (settings.doorbellEnabled) {
    const nest = await getNest(householdId);
    if (nest.deviceName) {
      doorbell = {
        label: nest.deviceLabel || "Front door",
        // Older cameras without browser-friendly live video still flash the screen, just without the view.
        alwaysOn: settings.doorbellAlwaysOn && nest.webrtc,
        live: nest.webrtc,
        alerts: settings.doorbellAlerts.split(",").filter(Boolean),
      };
    }
  }

  // Security camera: only its name; the screen fetches the picture from /api/hub/security-cam every 2 seconds.
  const securityCam = settings.securityCamEnabled && settings.securityCamUrl ? { name: settings.securityCamName || "Security camera" } : null;

  return jsonOk({
    build: process.env.SLIPNOTE_BUILD ?? "dev",
    reloadVersion: settings.reloadVersion,
    serverTime: now.toISOString(),
    timeZone: tz,
    household: household.name,
    settings: {
      showPhotos: settings.showPhotos,
      showWeather: settings.showWeather,
      showCalendar: settings.showCalendar,
      showTodos: settings.showTodos,
      showChores: settings.showChores,
      showShopping: settings.showShopping,
      showDinner: settings.showDinner,
      photoSeconds: settings.photoSeconds,
      layout: settings.layout,
      style: settings.style,
      photoFit: settings.photoFit,
      pixelShift: settings.pixelShift,
      swapHours: settings.swapHours,
      photoBreakMinutes: settings.photoBreakMinutes,
      quietStart: settings.quietStart,
      quietEnd: settings.quietEnd,
      quietMode: settings.quietMode,
      todayColor: settings.todayColor,
      calendarTextSize: settings.calendarTextSize,
      cameraSize: settings.cameraSize,
      presenceEnabled: settings.presenceEnabled,
      presenceIdleMinutes: settings.presenceIdleMinutes,
      screensaverStyle: settings.screensaverStyle,
      screensaverEffect: settings.screensaverEffect,
    },
    camera,
    securityCam,
    doorbell,
    weather,
    weatherMissing: settings.showWeather && (household.weatherLat == null || household.weatherLon == null),
    calendar,
    month,
    todos,
    shopping,
    chores,
    photos: photos?.photos ?? [],
    wifi,
    schoolMenuError: schoolMenu?.error ?? null,
  });
}

/** Open tasks on shared lists (not the shopping list) that are due today, overdue, or undated. */
async function hubTodos(householdId: string, timeZone: string, now: Date) {
  const { startUtc, endUtc } = zonedDayRange(timeZone, now);
  const items = await prisma.todoItem.findMany({
    where: {
      list: { householdId, visibility: "SHARED", kind: { not: "SHOPPING" } },
      status: { not: "DONE" },
      OR: [{ dueAt: null }, { dueAt: { lte: endUtc } }],
    },
    select: { id: true, title: true, dueAt: true },
    // Oldest due first (overdue ones), undated last, so the limit never drops an overdue task.
    orderBy: [{ dueAt: { sort: "asc", nulls: "last" } }, { id: "asc" }],
    take: 50,
  });
  return items
    .map((t) => ({ id: t.id, title: t.title, overdue: Boolean(t.dueAt && t.dueAt < startUtc), due: t.dueAt?.getTime() ?? Number.MAX_SAFE_INTEGER }))
    .sort((a, b) => Number(b.overdue) - Number(a.overdue) || a.due - b.due || a.title.localeCompare(b.title))
    .slice(0, 12)
    .map(({ due: _due, ...t }) => {
      void _due;
      return t;
    });
}

async function hubChores(householdId: string, timeZone: string, now: Date) {
  const kids = await prisma.childProfile.findMany({
    where: { householdId },
    orderBy: { createdAt: "asc" },
    include: { chores: { where: { active: true }, orderBy: { createdAt: "asc" } } },
  });
  if (!kids.length) return [];
  const { startUtc, endUtc } = zonedDayRange(timeZone, now);
  const done = new Set(
    (
      await prisma.choreCompletion.findMany({
        where: { child: { householdId }, completedAt: { gte: startUtc, lt: endUtc } },
        select: { choreId: true },
      })
    ).map((c) => c.choreId),
  );
  return kids
    .map((k) => ({
      name: k.name,
      chores: k.chores
        .filter((c) => choreDueToday(c.days, timeZone, now))
        .map((c) => ({ id: c.id, title: c.title, done: done.has(c.id) })),
    }))
    .filter((k) => k.chores.length > 0);
}
