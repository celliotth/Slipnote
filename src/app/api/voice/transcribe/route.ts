import { jsonError, jsonOk } from "@/lib/api";
import { requireApiAuth } from "@/lib/auth/guard";
import { isVoiceRateLimited, recordVoiceRequest } from "@/lib/auth/voice-rate-limit";
import { transcribeAudioBuffer } from "@/lib/voice/transcribe";
import { structureTranscript } from "@/lib/voice/structure";
import { prisma } from "@/lib/db";

export async function POST(req: Request) {
  const auth = await requireApiAuth(true);
  if ("error" in auth && auth.error) return auth.error;

  const userId = auth.session!.userId;
  if (await isVoiceRateLimited(userId, "transcribe")) {
    return jsonError("Too many transcriptions. Try again later.", 429);
  }

  const form = await req.formData().catch(() => null);
  const file = form?.get("audio");
  if (!(file instanceof Blob)) {
    return jsonError("Missing audio upload", 400);
  }

  const mime = file.type || "audio/webm";
  const ext = mime.includes("mp4") || mime.includes("aac") ? "m4a" : "webm";
  const buffer = Buffer.from(await file.arrayBuffer());
  if (buffer.length > 25 * 1024 * 1024) {
    return jsonError("Audio file too large (max 25MB)", 413);
  }

  let transcript: string;
  try {
    transcript = await transcribeAudioBuffer(buffer, `capture.${ext}`, mime);
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Transcription failed";
    return jsonError(msg, 502);
  }

  await recordVoiceRequest(userId, "transcribe");
  await recordVoiceRequest(userId, "structure");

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
    transcript,
    lists.map((l) => l.title),
    { people, meId: userId, spoken: true },
  );

  return jsonOk({ transcript, structured });
}