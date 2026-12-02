import { z } from "zod";
import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api";
import { requireAdminApi } from "@/lib/auth/admin";
import { normalizeLogin, validateLogin, wouldLeaveNoAdmin } from "@/lib/people";
import { logEvent } from "@/lib/log";

type Params = { params: Promise<{ id: string }> };

const patchSchema = z.object({
  name: z.string().trim().min(1).max(60).optional(),
  login: z.string().min(1).max(120).optional(),
  role: z.enum(["ADMIN", "MEMBER", "CHILD"]).optional(),
  /** Connect this sign-in to a child profile (their chores), or null to disconnect. */
  childProfileId: z.string().nullable().optional(),
});

async function household(auth: { session: { householdId: string } }) {
  return prisma.user.findMany({
    where: { householdId: auth.session.householdId },
    select: { id: true, role: true },
  });
}

export async function PATCH(req: Request, { params }: Params) {
  const auth = await requireAdminApi(true);
  if ("error" in auth && auth.error) return auth.error;
  const { id } = await params;
  const people = await household(auth as { session: { householdId: string } });
  const target = people.find((p) => p.id === id);
  if (!target) return jsonError("Person not found", 404);

  const parsed = patchSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError("Invalid change", 400);

  const data: { name?: string; email?: string; role?: "ADMIN" | "MEMBER" | "CHILD" } = {};
  if (parsed.data.name) data.name = parsed.data.name;
  if (parsed.data.login) {
    const login = normalizeLogin(parsed.data.login);
    const problem = validateLogin(login);
    if (problem) return jsonError(problem, 400);
    const taken = await prisma.user.findUnique({ where: { email: login }, select: { id: true } });
    if (taken && taken.id !== id) return jsonError("Someone already uses that sign-in name", 409);
    data.email = login;
  }
  if (parsed.data.role && parsed.data.role !== target.role) {
    if (wouldLeaveNoAdmin(people, id, { role: parsed.data.role })) {
      return jsonError("There must always be at least one admin", 400);
    }
    data.role = parsed.data.role;
  }

  if (parsed.data.childProfileId !== undefined) {
    if (parsed.data.childProfileId) {
      const profile = await prisma.childProfile.findFirst({
        where: { id: parsed.data.childProfileId, householdId: auth.session!.householdId },
        select: { id: true },
      });
      if (!profile) return jsonError("Child profile not found", 404);
    }
    await prisma.$transaction([
      prisma.childProfile.updateMany({ where: { userId: id }, data: { userId: null } }),
      ...(parsed.data.childProfileId
        ? [prisma.childProfile.update({ where: { id: parsed.data.childProfileId }, data: { userId: id } })]
        : []),
    ]);
  }

  const user = await prisma.user.update({
    where: { id },
    data,
    select: { id: true, name: true, email: true, role: true },
  });
  logEvent("info", "people", `${auth.user!.name} updated ${user.name}`, Object.keys(data).join(", ") || "no changes");
  return jsonOk({ user: { ...user, login: user.email } });
}

export async function DELETE(_req: Request, { params }: Params) {
  const auth = await requireAdminApi(true);
  if ("error" in auth && auth.error) return auth.error;
  const { id } = await params;
  if (id === auth.user!.id) return jsonError("You can't remove yourself", 400);
  const people = await household(auth as { session: { householdId: string } });
  const target = people.find((p) => p.id === id);
  if (!target) return jsonError("Person not found", 404);
  if (wouldLeaveNoAdmin(people, id, { remove: true })) {
    return jsonError("There must always be at least one admin", 400);
  }
  const who = await prisma.user.findUnique({ where: { id }, select: { name: true } });
  await prisma.user.delete({ where: { id } });
  logEvent("info", "people", `${auth.user!.name} removed ${who?.name ?? "a person"}`);
  return jsonOk({ ok: true });
}
