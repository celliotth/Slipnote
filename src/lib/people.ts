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

export type Role = "ADMIN" | "MEMBER" | "CHILD";

export interface PersonLite {
  id: string;
  role: Role;
}

/** True when this change would leave the household with nobody who can manage people. */
export function wouldLeaveNoAdmin(
  people: PersonLite[],
  targetId: string,
  change: { role?: Role; remove?: boolean },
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

export type CredentialKind = "PASSWORD" | "PIN";

/** A PIN is 4 to 8 digits. Obvious ones (0000, 1234, 8765) are refused. */
export function validatePin(pin: string): string | null {
  if (!/^\d{4,8}$/.test(pin)) return "A PIN is 4 to 8 digits, numbers only.";
  if (/^(\d)\1+$/.test(pin)) return "That PIN is too easy to guess. Avoid repeating one digit.";
  const d = [...pin].map(Number);
  const step = d[1] - d[0];
  if ((step === 1 || step === -1) && d.every((n, i) => i === 0 || n - d[i - 1] === step)) {
    return "That PIN is too easy to guess. Avoid counting up or down (like 1234).";
  }
  return null;
}

/** Rules for the secret a person signs in with, by type. */
export function validateSecret(kind: CredentialKind, secret: string): string | null {
  if (kind === "PIN") return validatePin(secret);
  if (secret.length < 12 || secret.length > 128) return "Use 12 to 128 characters for a password.";
  return null;
}

/** A random 6-digit PIN that passes the rules above. */
export function generatePin(): string {
  for (;;) {
    const pin = String(crypto.randomInt(0, 1_000_000)).padStart(6, "0");
    if (!validatePin(pin)) return pin;
  }
}
