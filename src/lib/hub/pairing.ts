import crypto from "node:crypto";
import { prisma } from "@/lib/db";
import { decryptAtRest, encryptAtRest } from "@/lib/crypto/secrets";
import { hashDisplayToken, looksLikeDisplayToken, newDisplayToken } from "./displays";

/** Letters and digits that can't be mixed up on a TV across the room (no I, L, O, 0 or 1). */
export const PAIR_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export const PAIR_CODE_LENGTH = 6;
const PAIR_MINUTES = 30;
/** Time a connected screen has to collect its link after the code is typed. */
const COLLECT_MINUTES = 10;
/**
 * Most codes kept at once. Anyone on the network can ask for codes, and the address used to limit
 * them can be faked, so past this the oldest unused codes make room instead of refusing everyone
 * (a screen whose code went this way just shows a new one).
 */
const MAX_WAITING = 500;

export function newPairCode(): string {
  let out = "";
  for (let i = 0; i < PAIR_CODE_LENGTH; i++) out += PAIR_ALPHABET[crypto.randomInt(PAIR_ALPHABET.length)];
  return out;
}

/** What someone typed ("k7q 4pm", "K7Q-4PM") as a code, or null if it can't be one. */
export function normalizePairCode(input: string): string | null {
  const code = input.toUpperCase().replace(/[\s-]/g, "");
  if (code.length !== PAIR_CODE_LENGTH) return null;
  for (const ch of code) if (!PAIR_ALPHABET.includes(ch)) return null;
  return code;
}

/** "K7Q4PM" as "K7Q 4PM", easier to read and type. */
export function formatPairCode(code: string): string {
  return `${code.slice(0, 3)} ${code.slice(3)}`;
}

/** A small in-memory limiter: at most `max` hits per key in each `windowMs`. Forgets the oldest keys first. */
export function makeLimiter(max: number, windowMs: number, maxKeys = 5000) {
  const hits = new Map<string, number[]>();
  return (key: string, now = Date.now()): boolean => {
    const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
    hits.delete(key);
    const ok = recent.length < max;
    if (ok) recent.push(now);
    hits.set(key, recent);
    while (hits.size > maxKeys) {
      const oldest = hits.keys().next().value;
      if (oldest === undefined) break;
      hits.delete(oldest);
    }
    return ok;
  };
}

export type PairStart =
  | { ok: true; secret: string; code: string; expiresAt: Date }
  | { ok: false; message: string };

/**
 * A new screen wants a code. The server makes the screen's secret, so nobody can choose it ahead
 * of time and plant it on someone else's TV. The screen keeps the secret to itself and uses it to
 * ask whether it has been connected yet.
 */
export async function startPairing(now = new Date()): Promise<PairStart> {
  await prisma.hubPairing.deleteMany({ where: { expiresAt: { lt: now } } });
  const waiting = await prisma.hubPairing.count();
  if (waiting >= MAX_WAITING) {
    const oldest = await prisma.hubPairing.findMany({
      where: { displayToken: null },
      orderBy: { createdAt: "asc" },
      take: waiting - MAX_WAITING + 1,
      select: { id: true },
    });
    // Only codes nobody has typed yet: one claimed meanwhile keeps its screen's link until collected.
    await prisma.hubPairing.deleteMany({ where: { id: { in: oldest.map((r) => r.id) }, displayToken: null } });
  }
  const secret = newDisplayToken();
  const expiresAt = new Date(now.getTime() + PAIR_MINUTES * 60_000);
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      const row = await prisma.hubPairing.create({
        data: { code: newPairCode(), secretHash: hashDisplayToken(secret), expiresAt },
      });
      return { ok: true, secret, code: row.code, expiresAt: row.expiresAt };
    } catch {
      // A code clash (very rare): try another code.
    }
  }
  return { ok: false, message: "Couldn't make a code. Try again." };
}

export type PairCheck =
  | { state: "waiting"; code: string; expiresAt: Date }
  | { state: "paired"; token: string }
  | { state: "expired" };

/**
 * A waiting screen asks how it's going. Once its code has been typed, it gets its own link secret.
 * It can ask again until the row expires, in case an answer got lost on the way.
 */
export async function checkPairing(secret: string, now = new Date()): Promise<PairCheck> {
  if (!looksLikeDisplayToken(secret)) return { state: "expired" };
  const row = await prisma.hubPairing.findUnique({ where: { secretHash: hashDisplayToken(secret) } });
  if (!row || row.expiresAt < now) return { state: "expired" };
  if (!row.displayToken) return { state: "waiting", code: row.code, expiresAt: row.expiresAt };
  try {
    return { state: "paired", token: decryptAtRest(row.displayToken) };
  } catch {
    return { state: "expired" };
  }
}

/** An admin typed the code shown on a screen: connect that screen to their household. */
export async function claimPairing(
  householdId: string,
  rawCode: string,
  name: string,
  now = new Date(),
  /** Reconnect this existing screen (its old link stops working) instead of adding a new one. */
  displayId?: string,
): Promise<{ ok: true; display: { id: string; name: string } } | { ok: false; message: string; status: number }> {
  const code = normalizePairCode(rawCode);
  if (!code) return { ok: false, status: 400, message: `The code is ${PAIR_CODE_LENGTH} letters and numbers, like K7Q 4PM.` };
  const pairing = await prisma.hubPairing.findUnique({ where: { code } });
  if (!pairing || pairing.expiresAt < now || pairing.displayToken) {
    return { ok: false, status: 404, message: "That code isn't on any screen right now. Check the TV and try again." };
  }
  const count = displayId ? 0 : await prisma.hubDisplay.count({ where: { householdId } });
  if (count >= 20) return { ok: false, status: 400, message: "That's a lot of screens. Remove one first." };
  const token = newDisplayToken();
  const TAKEN = "pairing-code-taken";
  const GONE = "screen-gone";
  try {
    const display = await prisma.$transaction(async (tx) => {
      // Mark the code used first: if two people type it at once, only one gets the screen.
      const taken = await tx.hubPairing.updateMany({
        where: { id: pairing.id, displayToken: null },
        data: { displayToken: encryptAtRest(token), expiresAt: new Date(now.getTime() + COLLECT_MINUTES * 60_000) },
      });
      if (!taken.count) throw new Error(TAKEN);
      if (displayId) {
        const moved = await tx.hubDisplay.updateMany({ where: { id: displayId, householdId }, data: { tokenHash: hashDisplayToken(token) } });
        if (!moved.count) throw new Error(GONE);
        return tx.hubDisplay.findFirstOrThrow({ where: { id: displayId, householdId }, select: { id: true, name: true } });
      }
      return tx.hubDisplay.create({
        data: { householdId, name, tokenHash: hashDisplayToken(token) },
        select: { id: true, name: true },
      });
    });
    return { ok: true, display };
  } catch (err) {
    if (err instanceof Error && err.message === TAKEN) {
      return { ok: false, status: 409, message: "That screen was just connected. Look at the TV." };
    }
    if (err instanceof Error && err.message === GONE) {
      return { ok: false, status: 404, message: "That screen was removed. Use Connect a screen instead." };
    }
    throw err;
  }
}
