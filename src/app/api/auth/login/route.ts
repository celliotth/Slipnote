import { z } from "zod";
import { prisma } from "@/lib/db";
import { verifyPassword } from "@/lib/auth/password";
import { getSession } from "@/lib/auth/session";
import { generateCsrfToken } from "@/lib/auth/csrf";
import { isLoginRateLimited, recordLoginAttempt } from "@/lib/auth/rate-limit";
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
  if (await isLoginRateLimited(email, ip)) {
    return jsonError("Too many login attempts. Try again later.", 429);
  }

  const user = await prisma.user.findUnique({
    where: { email: normalizeLogin(email) },
    include: { household: true },
  });

  const ok = user && (await verifyPassword(password, user.passwordHash));
  await recordLoginAttempt(email, ip, !!ok);
  if (!ok) return jsonError("Wrong sign-in or password", 401);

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
    },
    csrfToken,
  });
}