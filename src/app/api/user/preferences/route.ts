import { z } from "zod";
import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api";
import { requireApiAuth } from "@/lib/auth/guard";

const schema = z.object({
  defaultNoteVisibility: z.enum(["shared", "private"]),
});

export async function PATCH(req: Request) {
  const auth = await requireApiAuth(true);
  if ("error" in auth && auth.error) return auth.error;
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError("Invalid preferences", 400);

  const user = await prisma.user.update({
    where: { id: auth.session!.userId },
    data: {
      defaultNoteVisibility:
        parsed.data.defaultNoteVisibility === "private" ? "PRIVATE" : "SHARED",
    },
    select: { defaultNoteVisibility: true },
  });
  return jsonOk({
    defaultNoteVisibility: user.defaultNoteVisibility === "PRIVATE" ? "private" : "shared",
  });
}