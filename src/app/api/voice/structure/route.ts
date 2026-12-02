import { z } from "zod";
import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api";
import { requireApiAuth } from "@/lib/auth/guard";
import { isVoiceRateLimited, recordVoiceRequest } from "@/lib/auth/voice-rate-limit";
import { structureTranscript } from "@/lib/voice/structure";

const schema = z.object({
  transcript: z.string().min(1).max(20_000),
  spoken: z.boolean().optional(),
});

export async function POST(req: Request) {
  const auth = await requireApiAuth(true);
  if ("error" in auth && auth.error) return auth.error;

  const userId = auth.session!.userId;
  if (await isVoiceRateLimited(userId, "structure")) {
    return jsonError("Too many structuring requests. Try again later.", 429);
  }

  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError("Invalid transcript", 400);

  const lists = await prisma.todoList.findMany({
    where: { householdId: auth.session!.householdId },
    select: { title: true },
  });

  const people = await prisma.user.findMany({
    where: { householdId: auth.session!.householdId },
    orderBy: { createdAt: "asc" },
    select: { id: true, name: true },
  });
  const structured = await structureTranscript(
    parsed.data.transcript,
    lists.map((l) => l.title),
    { people, meId: userId, spoken: parsed.data.spoken ?? false },
  );
  await recordVoiceRequest(userId, "structure");

  return jsonOk({ structured });
}