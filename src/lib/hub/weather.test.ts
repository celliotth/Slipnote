import { describe, expect, it } from "vitest";
import { describeWeatherCode, shapeHubWeather } from "./weather";

describe("hub weather", () => {
  it("labels codes", () => {
    expect(describeWeatherCode(0).label).toBe("Clear");
    expect(describeWeatherCode(0, false).icon).toBe("🌙");
    expect(describeWeatherCode(63).label).toBe("Rain");
    expect(describeWeatherCode(96).label).toBe("Storms");
  });

  it("shapes the forecast from the current hour", () => {
    const hours = Array.from({ length: 24 }, (_, h) => `2026-12-13T${String(h).padStart(2, "0")}:00`);
    const w = shapeHubWeather(
      {
        current: {
          temperature_2m: 51.6,
          weather_code: 2,
          is_day: 1,
          apparent_temperature: 47.2,
          relative_humidity_2m: 69,
          wind_speed_10m: 10.4,
          wind_direction_10m: 140,
          surface_pressure: 1022.34,
        },
        hourly: {
          time: hours,
          temperature_2m: hours.map((_, i) => 40 + i),
          weather_code: hours.map(() => 0),
          precipitation_probability: hours.map(() => 10),
          is_day: hours.map(() => 1),
        },
        daily: {
          time: ["2026-12-13", "2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18"],
          temperature_2m_max: [60, 61, 62, 63, 64, 65],
          temperature_2m_min: [30, 31, 32, 33, 34, 35],
          weather_code: [2, 0, 61, 3, 71, 0],
          precipitation_probability_max: [5, 0, 80, 20, 40, 0],
          sunrise: ["2026-12-13T07:21"],
          sunset: ["2026-12-13T17:18"],
        },
      },
      "Bixby",
      "2026-12-13T14:20",
    );
    expect(w?.now.tempF).toBe(52);
    expect(w?.now.label).toBe("Partly cloudy");
    expect(w?.today).toEqual({ highF: 60, lowF: 30, rainChance: 5, sunrise: "2026-12-13T07:21", sunset: "2026-12-13T17:18" });
    expect(w?.now).toMatchObject({ feelsLikeF: 47, humidity: 69, windMph: 10, windDir: "SE", pressureHpa: 1022.3 });
    expect(w?.hours[0]?.time).toBe("2026-12-13T15:00");
    expect(w?.hours.map((h) => h.time.slice(11))).toEqual(["15:00", "17:00", "19:00", "21:00", "23:00"]);
    expect(w?.days).toHaveLength(5);
    expect(w?.days[2]?.label).toBe("Rain");
  });

  it("gives nothing without a current temperature", () => {
    expect(shapeHubWeather({}, null, "2026-12-13T00:00")).toBeNull();
  });
});
