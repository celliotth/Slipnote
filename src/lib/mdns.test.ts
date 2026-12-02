import { describe, expect, it } from "vitest";
import { answersFor } from "./mdns";

describe("answersFor", () => {
  it("answers questions about its own name", () => {
    expect(answersFor([{ name: "Slipnote.local", type: "A" }], "slipnote.local", "192.168.12.232")).toEqual([
      { name: "slipnote.local", type: "A", ttl: 120, data: "192.168.12.232" },
    ]);
  });
  it("ignores other names and record types", () => {
    expect(answersFor([{ name: "printer.local", type: "A" }], "slipnote.local", "1.2.3.4")).toEqual([]);
    expect(answersFor([{ name: "slipnote.local", type: "AAAA" }], "slipnote.local", "1.2.3.4")).toEqual([]);
  });
});
