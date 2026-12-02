import { headers } from "next/headers";
import { requireSession } from "./session";
import { verifyCsrf } from "./csrf";
import { jsonError } from "@/lib/api";
import { prisma } from "@/lib/db";
import { originFromHeaders, rememberOrigin } from "@/lib/known-origin";
import { childMayCall } from "@/lib/permissions";

export async function requireApiAuth(requireCsrf = false) {
  try {
    const session = await requireSession();
    rememberOrigin(originFromHeaders(await headers()));
    // A person removed by an admin keeps their cookie for days; stop it working immediately.
    const account = await prisma.user.findUnique({ where: { id: session.userId }, select: { id: true, role: true } });
    if (!account) return { error: jsonError("Unauthorized", 401) as Response };
    if (account.role === "CHILD") {
      const h = await headers();
      // No path header means the request did not pass the middleware: refuse (fail closed).
      if (!childMayCall(h.get("x-slipnote-path") ?? "", h.get("x-slipnote-method") ?? "")) {
        return { error: jsonError("This isn't available on a child account. Ask a parent.", 403) as Response };
      }
    }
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