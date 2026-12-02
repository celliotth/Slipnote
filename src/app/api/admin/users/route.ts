import { z } from "zod";
import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api";
import { requireAdminApi } from "@/lib/auth/admin";
import { hashPassword } from "@/lib/auth/password";
import { generatePin, generateTempPassword, normalizeLogin, validateLogin, validatePin } from "@/lib/people";
import { logEvent } from "@/lib/log";
import { childProfileForUser } from "@/lib/kids/profile-for-user";

export async function GET() {
  const auth = await requireAdminApi();
  if ("error" in auth && auth.error) return auth.error;
  const users = await prisma.user.findMany({
    where: { householdId: auth.session!.householdId },
    orderBy: { createdAt: "asc" },
    select: { id: true, name: true, email: true, role: true, credentialType: true, mustChangePassword: true, createdAt: true },
  });
  const children = await prisma.childProfile.findMany({
    where: { householdId: auth.session!.householdId },
    orderBy: { createdAt: "asc" },
    select: { id: true, name: true, userId: true },
  });
  return jsonOk({
    me: auth.user!.id,
    users: users.map((u) => ({ ...u, login: u.email, childProfileId: children.find((c) => c.userId === u.id)?.id ?? null })),
    children: children.map((c) => ({ id: c.id, name: c.name })),
  });
}

const createSchema = z.object({
  name: z.string().trim().min(1).max(60),
  login: z.string().min(1).max(120),
  role: z.enum(["ADMIN", "MEMBER", "CHILD"]).default("MEMBER"),
  credential: z.enum(["PASSWORD", "PIN"]).optional(),
  pin: z.string().max(20).optional(),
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

  // Family members default to a PIN (easy for kids), parents to a password.
  const credential = parsed.data.credential ?? (parsed.data.role === "ADMIN" ? "PASSWORD" : "PIN");
  let secret: string;
  let mustChange = true;
  let generatedPin: string | undefined;
  if (credential === "PIN") {
    const typed = parsed.data.pin?.trim();
    if (typed) {
      const bad = validatePin(typed);
      if (bad) return jsonError(bad, 400);
      secret = typed;
      mustChange = false; // the parent chose it on purpose
    } else {
      secret = generatedPin = generatePin();
    }
  } else {
    secret = generateTempPassword();
  }

  const user = await prisma.user.create({
    data: {
      name: parsed.data.name,
      email: login,
      passwordHash: await hashPassword(secret),
      mustChangePassword: mustChange,
      role: parsed.data.role,
      credentialType: credential,
      householdId: auth.session!.householdId,
    },
    select: { id: true, name: true, email: true, role: true, credentialType: true },
  });
  // A child added as a person gets their chores profile automatically when the names match.
  await childProfileForUser(user.id);
  logEvent("info", "people", `${auth.user!.name} added ${user.name}`, `${user.role === "ADMIN" ? "parent" : "family member"}, ${credential === "PIN" ? "PIN" : "password"}`);
  return jsonOk({
    user: { ...user, login: user.email },
    ...(credential === "PASSWORD" ? { temporaryPassword: secret } : generatedPin ? { pin: generatedPin } : {}),
  });
}
