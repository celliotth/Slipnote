import { describe, expect, it } from "vitest";
import { formatTodayCombinedReceipt } from "./templates";
import { documentToLegacyLines } from "./receipt-blocks";

describe("formatTodayCombinedReceipt layout", () => {
  it("prints calendar before tasks", () => {
    const receipt = formatTodayCombinedReceipt({
      columns: 48,
      subtitle: "Today · 2026-11-30",
      timeZone: "America/Chicago",
      events: [{ timeLabel: "9:00 AM", title: "Standup", location: "Kitchen" }],
      todos: [{ title: "Buy milk", done: false }],
    });
    const lines = documentToLegacyLines(receipt.document);
    const text = lines.join("\n").toLowerCase();
    const calIdx = text.indexOf("calendar");
    const tasksIdx = text.indexOf("tasks");
    const standupIdx = text.indexOf("standup");
    const milkIdx = text.indexOf("milk");
    expect(calIdx).toBeGreaterThan(-1);
    expect(tasksIdx).toBeGreaterThan(calIdx);
    expect(standupIdx).toBeGreaterThan(calIdx);
    expect(milkIdx).toBeGreaterThan(tasksIdx);
  });
});