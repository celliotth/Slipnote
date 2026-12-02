import { headers } from "next/headers";
import { requireSession } from "./session";
import { verifyCsrf } from "./csrf";
import { jsonError } from "@/lib/api";
import { prisma } from "@/lib/db";
import { originFromHeaders, rememberOrigin } from "@/lib/known-origin";

export async function requireApiAuth(requireCsrf = false) {
  try {
    const session = await requireSession();
    rememberOrigin(originFromHeaders(await headers()));
    // A person removed by an admin keeps their cookie for days; stop it working immediately.
    const exists = await prisma.user.findUnique({ where: { id: session.userId }, select: { id: true } });
    if (!exists) return { error: jsonError("Unauthorized", 401) as Response };
    if (requireCsrf) {
      const h = await headers();
      const token = h.get("x-csrf-token");
      if (!verifyCsrf(session.csrfToken, token)) {
        return { error: jsonError("Invalid CSRF token", 403) as Response };
      }
    }
    return { session };
  } catch {
    return { error: jsonError("Unauthorized", 401) as Response };
  }
}