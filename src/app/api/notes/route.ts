import { z } from "zod";
import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api";
import { requireApiAuth } from "@/lib/auth/guard";
import { noteWhereVisibleToUser } from "@/lib/visibility";

export async function GET(req: Request) {
  const auth = await requireApiAuth();
  if ("error" in auth && auth.error) return auth.error;

  const url = new URL(req.url);
  const q = url.searchParams.get("q")?.trim() ?? "";

  const notes = await prisma.note.findMany({
    where: {
      AND: [
        noteWhereVisibleToUser(auth.session!.householdId, auth.session!.userId),
        ...(q
          ? [
              {
                OR: [
                  { title: { contains: q, mode: "insensitive" as const } },
                  { body: { contains: q, mode: "insensitive" as const } },
                ],
              },
            ]
          : []),
      ],
    },
    orderBy: { createdAt: "desc" },
    take: 100,
    include: {
      author: { select: { id: true, name: true, email: true } },
    },
  });
  return jsonOk({ notes });
}

const createSchema = z.object({
  template: z.enum(["love", "reminder", "shopping"]),
  title: z.string().max(80).optional(),
  body: z.string().min(1).max(2000),
  qrPayload: z.string().max(500).optional(),
  visibility: z.enum(["shared", "private"]).optional(),
});

export async function POST(req: Request) {
  const auth = await requireApiAuth(true);
  if ("error" in auth && auth.error) return auth.error;
  const parsed = createSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError("Invalid note", 400);

  const user = await prisma.user.findUnique({
    where: { id: auth.session!.userId },
    select: { defaultNoteVisibility: true },
  });
  const visibility =
    parsed.data.visibility?.toUpperCase() === "PRIVATE"
      ? "PRIVATE"
      : parsed.data.visibility?.toUpperCase() === "SHARED"
        ? "SHARED"
        : user?.defaultNoteVisibility ?? "SHARED";

  const note = await prisma.note.create({
    data: {
      householdId: auth.session!.householdId,
      authorId: auth.session!.userId,
      template: parsed.data.template,
      title: parsed.data.title ?? null,
      body: parsed.data.body,
      visibility,
    },
    include: { author: { select: { id: true, name: true } } },
  });

  return jsonOk({ note, qrPayload: parsed.data.qrPayload ?? null });
}