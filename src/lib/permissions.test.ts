import { describe, expect, it } from "vitest";
import { childMayCall } from "./permissions";

describe("child account permissions", () => {
  it("lets a child use the everyday features", () => {
    for (const [path, method] of [
      ["/api/auth/me", "GET"],
      ["/api/todos", "GET"],
      ["/api/todos/items/abc", "PATCH"],
      ["/api/board/items", "GET"],
      ["/api/notes", "POST"],
      ["/api/shopping", "POST"],
      ["/api/surprise-notes", "POST"],
      ["/api/kids/mine", "GET"],
      ["/api/kids/children", "GET"],
      ["/api/kids/chores/c1/complete", "POST"],
      ["/api/kids/children/k1/print", "POST"],
      ["/api/today", "GET"],
      ["/api/print/enqueue", "POST"],
      ["/api/print/preview", "POST"],
      ["/api/print/quick", "POST"],
      ["/api/print/jobs", "GET"],
      ["/api/print/jobs/j1/reprint", "POST"],
      ["/api/household/settings", "GET"],
      ["/api/household/people", "GET"],
    ] as const) {
      expect(childMayCall(path, method), `${method} ${path}`).toBe(true);
    }
  });

  it("keeps a child out of settings, printers, people and troubleshooting", () => {
    for (const [path, method] of [
      ["/api/household/settings", "PATCH"],
      ["/api/printers", "POST"],
      ["/api/printers/p1", "DELETE"],
      ["/api/printers/p1", "PATCH"],
      ["/api/admin/users", "GET"],
      ["/api/admin/users", "POST"],
      ["/api/admin/users/u1", "DELETE"],
      ["/api/diagnostics", "GET"],
      ["/api/diagnostics/check", "POST"],
      ["/api/diagnostics/log", "GET"],
      ["/api/diagnostics/voice", "POST"],
      ["/api/household/geocode", "POST"],
      ["/api/calendar/sources", "POST"],
      ["/api/inbound/config", "PATCH"],
      ["/api/integrations/v1/print-today", "POST"],
      ["/api/guest/links", "POST"],
      ["/api/setup/scan", "POST"],
    ] as const) {
      expect(childMayCall(path, method), `${method} ${path}`).toBe(false);
    }
  });

  it("lets a child see chores but not add, edit or remove them", () => {
    expect(childMayCall("/api/kids/chores", "POST")).toBe(false);
    expect(childMayCall("/api/kids/children", "POST")).toBe(false);
    expect(childMayCall("/api/kids/children/k1", "PATCH")).toBe(false);
    expect(childMayCall("/api/kids/children/k1", "DELETE")).toBe(false);
  });

  it("does not let a child manage print jobs", () => {
    for (const p of ["/api/print/jobs/j1/cancel", "/api/print/jobs/j1/restart", "/api/print/jobs/cancel-all", "/api/print/jobs/restart-held"]) {
      expect(childMayCall(p, "POST"), p).toBe(false);
    }
  });

  it("refuses unknown paths, empty paths, and look-alike prefixes", () => {
    expect(childMayCall("", "GET")).toBe(false);
    expect(childMayCall("/api/unknown", "GET")).toBe(false);
    expect(childMayCall("/api/todosecret", "GET")).toBe(false);
    expect(childMayCall("/api/notes/../admin/users", "GET")).toBe(false);
    expect(childMayCall("/api/notes//admin/users", "GET")).toBe(false);
    expect(childMayCall("/api/notes/%2e%2e/admin/users", "GET")).toBe(false);
    expect(childMayCall("/api/notes\\..\\admin", "GET")).toBe(false);
  });
});
