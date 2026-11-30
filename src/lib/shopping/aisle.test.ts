import { describe, expect, it } from "vitest";
import {
  groupShoppingByAisle,
  guessShoppingAisle,
  parseShoppingUtterance,
  sortShoppingAisles,
} from "./aisle";

describe("guessShoppingAisle", () => {
  it("classifies produce and dairy", () => {
    expect(guessShoppingAisle("bananas")).toBe("Produce");
    expect(guessShoppingAisle("whole milk")).toBe("Dairy & eggs");
  });
});

describe("groupShoppingByAisle", () => {
  it("groups and infers aisles", () => {
    const map = groupShoppingByAisle([
      { title: "Milk", done: false },
      { title: "Bananas", done: false },
    ]);
    const keys = sortShoppingAisles([...map.keys()]);
    expect(keys[0]).toBe("Produce");
    expect(map.get("Dairy & eggs")?.[0].title).toBe("Milk");
  });
});

describe("parseShoppingUtterance", () => {
  it("splits commas and and", () => {
    expect(parseShoppingUtterance("milk, eggs and bread")).toEqual([
      "milk",
      "eggs",
      "bread",
    ]);
  });
});