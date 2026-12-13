import { describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({
  prisma: {
    hubDisplay: { findMany: vi.fn(), updateMany: vi.fn() },
  },
}));
vi.mock("@/lib/db", () => db);

import { displayOverrides, readOverrides, turnOffScreenDoorbells, withOverrides } from "./display-overrides";
import { SCREEN_PRESETS } from "./screen-presets";

describe("per-screen settings", () => {
  it("keeps only what a screen may set, and drops bad values", () => {
    expect(readOverrides('{"calendarWeeks":2,"showPhotos":false}')).toEqual({ calendarWeeks: 2, showPhotos: false });
    expect(readOverrides('{"calendarWeeks":2,"wifiPassword":"x","quietStart":"01:00","style":"weird"}')).toEqual({ calendarWeeks: 2 });
    expect(readOverrides("not json")).toEqual({});
    expect(readOverrides(null)).toEqual({});
    expect(displayOverrides.safeParse({ driveFolderUrl: "x" }).success).toBe(false);
  });

  it("puts the screen's choices on top of the main settings", () => {
    const main = { showPhotos: true, calendarWeeks: 4, style: "classic" };
    expect(withOverrides(main, { calendarWeeks: 2 })).toEqual({ showPhotos: true, calendarWeeks: 2, style: "classic" });
  });

  it("has presets that are all allowed", () => {
    for (const p of SCREEN_PRESETS) expect(displayOverrides.safeParse(p.overrides).success).toBe(true);
  });

  it("turns the doorbell off on every screen when the doorbell is disconnected", async () => {
    db.prisma.hubDisplay.findMany.mockResolvedValue([
      { id: "a", overrides: '{"doorbellEnabled":true,"calendarWeeks":2}' },
      { id: "b", overrides: '{"calendarWeeks":3}' },
    ]);
    await turnOffScreenDoorbells("h1");
    expect(db.prisma.hubDisplay.updateMany).toHaveBeenCalledTimes(1);
    expect(db.prisma.hubDisplay.updateMany).toHaveBeenCalledWith({ where: { id: "a", householdId: "h1" }, data: { overrides: '{"calendarWeeks":2}' } });
  });
});
