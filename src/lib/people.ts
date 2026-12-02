import crypto from "node:crypto";

// No 0/O, 1/l/I or punctuation: this is read off a screen and typed by hand.
const PASSWORD_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";

/** One-time password handed to a person by an admin; they must change it at first sign-in. */
export function generateTempPassword(): string {
  let out = "";
  for (let i = 0; i < 16; i++) out += PASSWORD_ALPHABET[crypto.randomInt(PASSWORD_ALPHABET.length)];
  return out;
}

/** Sign-in names are lowercase, no spaces, 2-80 characters. They can be an email or any short name. */
export function normalizeLogin(raw: string): string {
  return raw.trim().toLowerCase();
}

export function validateLogin(login: string): string | null {
  if (login.length < 2 || login.length > 80) return "Use 2 to 80 characters for the sign-in name.";
  if (/\s/.test(login)) return "The sign-in name can't contain spaces.";
  return null;
}

export interface PersonLite {
  id: string;
  role: "ADMIN" | "MEMBER";
}

/** True when this change would leave the household with nobody who can manage people. */
export function wouldLeaveNoAdmin(
  people: PersonLite[],
  targetId: string,
  change: { role?: "ADMIN" | "MEMBER"; remove?: boolean },
): boolean {
  const remaining = people
    .map((p) => {
      if (p.id !== targetId) return p;
      if (change.remove) return null;
      return { ...p, role: change.role ?? p.role };
    })
    .filter((p): p is PersonLite => p !== null);
  return !remaining.some((p) => p.role === "ADMIN");
}
