import { describe, expect, it } from "vitest";
import { afterEach, vi } from "vitest";
import { fetchSchoolMenu, mealViewerSchool, parseMealViewer } from "./school-menu";

describe("MealViewer school name", () => {
  it("takes the name from the school's page link or a bare name", () => {
    expect(mealViewerSchool("https://schools.mealviewer.com/school/BixbyMiddleSchool")).toBe("BixbyMiddleSchool");
    expect(mealViewerSchool("schools.mealviewer.com/school/BixbyMiddleSchool?x=1")).toBe("BixbyMiddleSchool");
    expect(mealViewerSchool("Bixby Middle School")).toBe("BixbyMiddleSchool");
    expect(mealViewerSchool("")).toBe(null);
    expect(mealViewerSchool("https://example.com/evil")).toBe(null);
    expect(mealViewerSchool("../../etc")).toBe(null);
    expect(mealViewerSchool("https://schools.mealviewer.com/school/St%Mary")).toBe(null);
  });
});

const sample = {
  menuSchedules: [
    {
      dateInformation: { dateFull: "2026-12-14T00:00:00" },
      menuBlocks: [
        {
          blockName: "Breakfast",
          cafeteriaLineList: { data: [{ foodItemList: { data: [{ item_Name: "Pancakes" }, { item_Name: "Choice of Milk" }] } }] },
        },
        {
          blockName: "Lunch",
          cafeteriaLineList: {
            data: [
              { foodItemList: { data: [{ item_Name: "Choice Of:" }, { item_Name: "Chicken Nuggets" }, { item_Name: "Corn" }] } },
              { foodItemList: { data: [{ item_Name: "Pizza" }, { item_Name: "corn" }] } },
            ],
          },
        },
      ],
    },
    { DateInformation: { DateFull: "12/15/2026" }, MenuBlocks: [{ BlockName: "Lunch", CafeteriaLineList: { Data: [{ FoodItemList: { Data: [{ Item_Name: "Tacos" }] } }] } }] },
    { dateInformation: { dateFull: "2026-12-16T00:00:00" }, menuBlocks: [] },
  ],
};

describe("MealViewer menu", () => {
  it("keeps only the meals asked for, without headings or repeats", () => {
    const menu = parseMealViewer(sample, ["lunch"]);
    expect(menu.get("2026-12-14")).toEqual([{ meal: "Lunch", items: "Chicken Nuggets, Corn, Pizza" }]);
    expect(menu.get("2026-12-15")).toEqual([{ meal: "Lunch", items: "Tacos" }]);
    expect(menu.has("2026-12-16")).toBe(false);
  });

  it("keeps whole food names when a second block repeats some of them", () => {
    const two = {
      menuSchedules: [
        {
          dateInformation: { dateFull: "2026-12-14T00:00:00" },
          menuBlocks: [
            { blockName: "Lunch", cafeteriaLineList: { data: [{ foodItemList: { data: [{ item_Name: "Chicken, Rice" }] } }] } },
            { blockName: "Lunch", cafeteriaLineList: { data: [{ foodItemList: { data: [{ item_Name: "Rice" }, { item_Name: "chicken, rice" }] } }] } },
          ],
        },
      ],
    };
    expect(parseMealViewer(two, ["lunch"]).get("2026-12-14")).toEqual([{ meal: "Lunch", items: "Chicken, Rice, Rice" }]);
  });

  it("can show breakfast too", () => {
    const menu = parseMealViewer(sample, ["breakfast", "lunch"]);
    expect(menu.get("2026-12-14")?.map((m) => m.meal)).toEqual(["Breakfast", "Lunch"]);
    expect(menu.get("2026-12-14")?.[0]?.items).toBe("Pancakes");
  });

  it("copes with an empty or odd response", () => {
    expect(parseMealViewer(null, ["lunch"]).size).toBe(0);
    expect(parseMealViewer({ menuSchedules: "nope" }, ["lunch"]).size).toBe(0);
  });
});

describe("MealViewer requests", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("asks with ISO dates, then falls back to US dates with /0", async () => {
    const urls: string[] = [];
    vi.stubGlobal("fetch", async (url: string) => {
      urls.push(url);
      if (url.endsWith("/0")) return new Response(JSON.stringify(sample), { status: 200 });
      return new Response("nope", { status: 400 });
    });
    const r = await fetchSchoolMenu("TestSchool", "2026-12-14", "2026-12-18", ["lunch"], { force: true });
    expect(urls).toEqual([
      "https://api.mealviewer.com/api/v4/school/TestSchool/2026-12-14/2026-12-18",
      "https://api.mealviewer.com/api/v4/school/TestSchool/12-14-2026/12-18-2026/0",
    ]);
    expect(r.error).toBe(null);
    expect(r.menu.get("2026-12-15")?.[0]?.items).toBe("Tacos");
  });

  it("says so in plain words when MealViewer can't be reached", async () => {
    vi.stubGlobal("fetch", async () => {
      throw new TypeError("fetch failed");
    });
    const r = await fetchSchoolMenu("Other", "2026-12-14", "2026-12-18", ["lunch"], { force: true });
    expect(r.error).toMatch(/didn't answer/);
  });
});
