import { z } from "zod";
import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api";
import { requireAdminApi } from "@/lib/auth/admin";
import { hashPassword } from "@/lib/auth/password";
import { generateTempPassword, normalizeLogin, validateLogin } from "@/lib/people";
import { logEvent } from "@/lib/log";

export async function GET() {
  const auth = await requireAdminApi();
  if ("error" in auth && auth.error) return auth.error;
  const users = await prisma.user.findMany({
    where: { householdId: auth.session!.householdId },
    orderBy: { createdAt: "asc" },
    select: { id: true, name: true, email: true, role: true, mustChangePassword: true, createdAt: true },
  });
  return jsonOk({
    me: auth.user!.id,
    users: users.map((u) => ({ ...u, login: u.email })),
  });
}

const createSchema = z.object({
  name: z.string().trim().min(1).max(60),
  login: z.string().min(1).max(120),
  role: z.enum(["ADMIN", "MEMBER"]).default("MEMBER"),
});

export async function POST(req: Request) {
  const auth = await requireAdminApi(true);
  if ("error" in auth && auth.error) return auth.error;
  const parsed = createSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError("Enter a name and a sign-in name", 400);

  const login = normalizeLogin(parsed.data.login);
  const problem = validateLogin(login);
  if (problem) return jsonError(problem, 400);
  if (await prisma.user.findUnique({ where: { email: login }, select: { id: true } })) {
    return jsonError("Someone already uses that sign-in name", 409);
  }

  const temporaryPassword = generateTempPassword();
  const user = await prisma.user.create({
    data: {
      name: parsed.data.name,
      email: login,
      passwordHash: await hashPassword(temporaryPassword),
      mustChangePassword: true,
      role: parsed.data.role,
      householdId: auth.session!.householdId,
    },
    select: { id: true, name: true, email: true, role: true },
  });
  logEvent("info", "people", `${auth.user!.name} added ${user.name}`, user.role === "ADMIN" ? "admin" : "member");
  return jsonOk({ user: { ...user, login: user.email }, temporaryPassword });
}
