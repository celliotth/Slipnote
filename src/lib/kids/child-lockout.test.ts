import { it, expect } from "vitest";
import { childMayCall } from "@/lib/permissions";
it("child accounts cannot reach rewards, chore edits or the checklist", () => {
  for (const [p, m] of [["/api/kids/rewards", "GET"], ["/api/kids/rewards/x/redeem", "POST"], ["/api/kids/chores/x", "PATCH"], ["/api/kids/chores", "POST"], ["/api/setup/checklist", "GET"], ["/api/household/settings", "PATCH"]] as const) {
    expect(childMayCall(p, m), `${m} ${p}`).toBe(false);
  }
  expect(childMayCall("/api/kids/chores/abc/complete", "POST")).toBe(true);
});
