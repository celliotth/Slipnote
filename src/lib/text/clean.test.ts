import { describe, expect, it } from "vitest";
import { removeFillers, tidyText, tidyTitle } from "./clean";

describe("tidyText", () => {
  it("fixes the typos from a real test note", () => {
    expect(tidyText("hello this is my test note tha ti need to do laundy, and take in the trash.")).toBe(
      "Hello this is my test note that I need to do laundry, and take in the trash.",
    );
  });
  it("fixes common slips and capitalises", () => {
    expect(tidyText("i dont know. teh dishwaher is full")).toBe("I don't know. The dishwasher is full");
  });
  it("leaves names and good text alone", () => {
    expect(tidyText("Tell Rhonda to feed the dogs.")).toBe("Tell Rhonda to feed the dogs.");
  });
});

describe("spoken filler", () => {
  it("drops ums, okays and stutters", () => {
    expect(tidyText("um okay so I need to, uh, do the the laundry and, you know, take out the trash", { spoken: true })).toBe(
      "I need to, do the laundry and, take out the trash",
    );
  });
  it("drops filler at the start of later sentences", () => {
    expect(removeFillers("Do laundry. Okay, so feed the dogs. Um, call Sam.")).toBe("Do laundry. feed the dogs. call Sam.");
  });
  it("does not strip real words that contain filler letters", () => {
    expect(tidyText("Hummus and ermine hats", { spoken: true })).toBe("Hummus and ermine hats");
  });
});

describe("tidyTitle", () => {
  it("drops the trailing full stop", () => {
    expect(tidyTitle("hand lanudry.")).toBe("Hand laundry");
  });
});
