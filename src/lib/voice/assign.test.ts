import { describe, expect, it } from "vitest";
import { structureTranscriptHeuristic, splitIntoTasks } from "./heuristic";
import { findPerson, resolveAssignee } from "./people";

const me = { id: "u-chris", name: "Chris" };
const rhonda = { id: "u-rhonda", name: "Rhonda" };
const people = [me, rhonda];

describe("who a spoken to-do is for", () => {
  it("splits the example sentence into tasks for me and for Rhonda", () => {
    const items = splitIntoTasks(
      "I need to do laundry, take out the trash, unload the dishwasher, and tell Rhonda to feed the dogs.",
      people,
      me.id,
    );
    expect(items.map((i) => [i.title, i.assigneeId])).toEqual([
      ["Do laundry", me.id],
      ["Take out the trash", me.id],
      ["Unload the dishwasher", me.id],
      ["Feed the dogs", rhonda.id],
    ]);
  });

  it("works through the whole note parser", () => {
    const r = structureTranscriptHeuristic(
      "I need to do laundry, take out the trash, unload the dishwasher, and tell Rhonda to feed the dogs.",
      [],
      new Date(),
      { people, meId: me.id },
    );
    expect(r.items).toHaveLength(4);
    expect(r.items.filter((i) => i.assigneeId === me.id)).toHaveLength(3);
    expect(r.items.find((i) => i.assigneeId === rhonda.id)?.title).toBe("Feed the dogs");
  });

  it("handles 'and' between tasks without commas", () => {
    const items = splitIntoTasks("I need to take out the trash and unload the dishwasher", people, me.id);
    expect(items.map((i) => i.title)).toEqual(["Take out the trash", "Unload the dishwasher"]);
  });

  it("does not split 'salt and pepper' into two tasks", () => {
    const items = splitIntoTasks("I need to buy salt and pepper", people, me.id);
    expect(items.map((i) => i.title)).toEqual(["Buy salt and pepper"]);
  });

  it("understands other ways of giving someone a task", () => {
    expect(splitIntoTasks("Ask Rhonda to call the vet", people, me.id)[0]).toMatchObject({ title: "Call the vet", assigneeId: rhonda.id });
    expect(splitIntoTasks("Remind Rhonda to pay the water bill", people, me.id)[0]).toMatchObject({ assigneeId: rhonda.id });
    expect(splitIntoTasks("Rhonda needs to feed the dogs", people, me.id)[0]).toMatchObject({ title: "Feed the dogs", assigneeId: rhonda.id });
  });

  it("keeps a task for me when the name is not someone in the household", () => {
    const items = splitIntoTasks("tell Bob to bring the ladder", people, me.id);
    expect(items[0]!.assigneeId).toBe(me.id);
  });

  it("keeps spoken due dates per task", () => {
    const items = splitIntoTasks("I need to call the dentist on Friday and tell Rhonda to feed the dogs", people, me.id);
    expect(items[0]!.dueAt).not.toBeNull();
    expect(items[1]!.assigneeId).toBe(rhonda.id);
  });

  it("still works with no people known", () => {
    const r = structureTranscriptHeuristic("I need to do laundry and take out the trash.");
    expect(r.items.map((i) => i.title)).toEqual(["Do laundry", "Take out the trash"]);
  });
});

describe("matching names", () => {
  it("finds people by first name, ignoring case and possessives", () => {
    expect(findPerson("rhonda", people)?.id).toBe(rhonda.id);
    expect(findPerson("Rhonda's", people)?.id).toBe(rhonda.id);
    expect(findPerson("Nobody", people)).toBeNull();
  });
  it("treats me, I and unknown names as the writer", () => {
    expect(resolveAssignee("me", people, me.id)).toBe(me.id);
    expect(resolveAssignee(null, people, me.id)).toBe(me.id);
    expect(resolveAssignee("Rhonda", people, me.id)).toBe(rhonda.id);
    expect(resolveAssignee("Zed", people, me.id)).toBe(me.id);
  });
});
