import { headers } from "next/headers";
import { requireSession } from "./session";
import { verifyCsrf } from "./csrf";
import { jsonError } from "@/lib/api";

export async function requireApiAuth(requireCsrf = false) {
  try {
    const session = await requireSession();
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