import { z } from "zod";
import { prisma } from "@/lib/db";
import { verifyPassword } from "@/lib/auth/password";
import { getSession } from "@/lib/auth/session";
import { generateCsrfToken } from "@/lib/auth/csrf";
import { isLoginRateLimited, isPinAccountLocked, recordLoginAttempt } from "@/lib/auth/rate-limit";
import { jsonError, jsonOk } from "@/lib/api";
import { ensureHouseholdAdmin } from "@/lib/auth/admin";
import { normalizeLogin } from "@/lib/people";

const bodySchema = z.object({
  email: z.string().trim().min(1).max(120),
  password: z.string().min(1),
});

export async function POST(req: Request) {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  const json = await req.json().catch(() => null);
  const parsed = bodySchema.safeParse(json);
  if (!parsed.success) return jsonError("Invalid request", 400);

  const { email, password } = parsed.data;
  const user = await prisma.user.findUnique({
    where: { email: normalizeLogin(email) },
    include: { household: true },
  });

  // PIN accounts get the stricter per-account lock AND the usual per-address limit, so guesses
  // spread across many accounts from one place are still stopped.
  const locked =
    (await isLoginRateLimited(email, ip)) || (user?.credentialType === "PIN" && (await isPinAccountLocked(email)));
  if (locked) {
    return jsonError(
      user?.credentialType === "PIN"
        ? "Too many wrong tries. Wait 15 minutes, or ask a parent to reset your PIN."
        : "Too many login attempts. Try again later.",
      429,
    );
  }

  const ok = user && (await verifyPassword(password, user.passwordHash));
  await recordLoginAttempt(email, ip, !!ok);
  if (!ok) return jsonError("Wrong sign-in, password or PIN", 401);

  await ensureHouseholdAdmin(user!.householdId);
  const csrfToken = generateCsrfToken();
  const session = await getSession();
  session.userId = user!.id;
  session.householdId = user!.householdId;
  session.csrfToken = csrfToken;
  await session.save();

  return jsonOk({
    user: {
      id: user!.id,
      name: user!.name,
      email: user!.email,
      mustChangePassword: user!.mustChangePassword,
      credentialType: user!.credentialType,
    },
    csrfToken,
  });
}