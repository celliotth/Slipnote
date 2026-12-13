import type { HubScreenOverrides } from "@/lib/client-api";

/** Ready-made choices for common screens. */
export const SCREEN_PRESETS: { id: string; name: string; overrides: HubScreenOverrides }[] = [
  {
    id: "small-tablet",
    name: "Small tablet: two weeks, time and weather",
    overrides: {
      showCalendar: true,
      showWeather: true,
      showPhotos: false,
      showTodos: false,
      showChores: false,
      showShopping: false,
      showDinner: false,
      showWifi: false,
      calendarDays: 14,
      calendarWeeks: 2,
      // Two whole weeks as a grid, whichever way up the tablet is.
      layout: "portrait",
      style: "classic",
      photoBreakMinutes: 0,
      cameraId: "",
    },
  },
  {
    id: "calendar-door",
    name: "Calendar and doorbell only",
    overrides: {
      showCalendar: true,
      showWeather: true,
      showPhotos: false,
      showTodos: false,
      showChores: false,
      showShopping: false,
      showWifi: false,
      photoBreakMinutes: 0,
      cameraId: "",
      doorbellEnabled: true,
    },
  },
];
