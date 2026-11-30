import { describe, expect, it } from "vitest";
import { formatShoppingListReceipt } from "./templates";

describe("formatShoppingListReceipt", () => {
  it("includes aisle headers and checkboxes", () => {
    const receipt = formatShoppingListReceipt({
      columns: 32,
      groups: [
        {
          aisle: "Produce",
          items: [{ title: "Bananas", done: false }],
        },
        {
          aisle: "Dairy & eggs",
          items: [{ title: "Milk", done: false }],
        },
      ],
    });
    const text = receipt.displayLines.join("\n");
    expect(text).toContain("Produce");
    expect(text).toContain("[ ] Bananas");
    expect(text).toMatch(/Dairy/);
    expect(text).toContain("[ ] Milk");
  });
});