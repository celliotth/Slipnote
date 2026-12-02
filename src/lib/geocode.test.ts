import { describe, expect, it } from "vitest";
import { geocodePlace } from "./geocode";

const reply = (body: unknown, ok = true) => Promise.resolve({ ok, json: () => Promise.resolve(body) });

describe("geocodePlace", () => {
  it("uses OpenStreetMap for an address and saves only a city-level label with rounded coordinates", async () => {
    const calls: string[] = [];
    const r = await geocodePlace("123 Main St, Tulsa", (url) => {
      calls.push(url);
      return reply([
        {
          lat: "36.153982",
          lon: "-95.992775",
          display_name: "123, Main Street, Tulsa, Tulsa County, Oklahoma, United States",
          address: { house_number: "123", road: "Main Street", city: "Tulsa", state: "Oklahoma", country_code: "us" },
        },
      ]);
    });
    expect(r).toEqual({ ok: true, lat: 36.15, lon: -95.99, label: "Tulsa, Oklahoma" });
    expect(calls).toHaveLength(1);
    expect(calls[0]).toContain("nominatim.openstreetmap.org");
    // the street address must not leak into the saved label
    expect(JSON.stringify(r)).not.toContain("Main");
  });

  it("falls back to Open-Meteo when OpenStreetMap finds nothing", async () => {
    const r = await geocodePlace("74103", (url) =>
      url.includes("nominatim")
        ? reply([])
        : reply({ results: [{ name: "Tulsa", latitude: 36.1539, longitude: -95.9928, admin1: "Oklahoma", country: "United States" }] }),
    );
    expect(r).toEqual({ ok: true, lat: 36.15, lon: -95.99, label: "Tulsa, Oklahoma" });
  });

  it("falls back when OpenStreetMap is unreachable", async () => {
    const r = await geocodePlace("Tulsa", (url) =>
      url.includes("nominatim") ? Promise.reject(new Error("down")) : reply({ results: [{ name: "Tulsa", latitude: 36.15, longitude: -95.99, country: "United States" }] }),
    );
    expect(r).toMatchObject({ ok: true, label: "Tulsa, United States" });
  });

  it("says not found when both services answer with nothing", async () => {
    const r = await geocodePlace("zzzzzzzz", (url) => (url.includes("nominatim") ? reply([]) : reply({})));
    expect(r).toEqual({ ok: false, reason: "not_found" });
  });

  it("says unreachable when neither service can be reached", async () => {
    const r = await geocodePlace("Tulsa", () => Promise.reject(new Error("offline")));
    expect(r).toEqual({ ok: false, reason: "unreachable" });
  });

  it("rejects very short input without calling anyone", async () => {
    let called = false;
    const r = await geocodePlace("ab", () => {
      called = true;
      return reply([]);
    });
    expect(r).toEqual({ ok: false, reason: "too_short" });
    expect(called).toBe(false);
  });
});
