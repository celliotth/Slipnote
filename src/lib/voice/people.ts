export interface Person {
  id: string;
  name: string;
}

const norm = (s: string) => s.trim().toLowerCase().replace(/['’]s$/, "");

/** Find a household member from a spoken or written name ("Rhonda", "rhonda's", "Rhonda Smith"). */
export function findPerson(token: string, people: Person[]): Person | null {
  const t = norm(token);
  if (!t) return null;
  const exact = people.find((p) => norm(p.name) === t);
  if (exact) return exact;
  const first = people.filter((p) => norm(p.name).split(/\s+/)[0] === t);
  return first.length === 1 ? first[0]! : null;
}

/** Who a task is for. Anything unclear (or "me") is the person writing the note. */
export function resolveAssignee(raw: string | null | undefined, people: Person[], meId: string): string {
  if (!raw) return meId;
  const t = norm(raw);
  if (["me", "i", "myself", "self", "mine"].includes(t)) return meId;
  return findPerson(raw, people)?.id ?? meId;
}
