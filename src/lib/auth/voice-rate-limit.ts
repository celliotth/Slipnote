import { prisma } from "@/lib/db";
import { voiceConfig } from "@/config/voice";

export type VoiceRequestKind = "transcribe" | "structure" | "shopping";

export async function isVoiceRateLimited(
  userId: string,
  kind: VoiceRequestKind,
): Promise<boolean> {
  const since = new Date(Date.now() - voiceConfig.rateLimit.windowMs);
  const max =
    kind === "transcribe"
      ? voiceConfig.rateLimit.transcribeMax
      : kind === "shopping"
        ? voiceConfig.rateLimit.structureMax
        : voiceConfig.rateLimit.structureMax;
  const count = await prisma.voiceRequest.count({
    where: { userId, kind, createdAt: { gte: since } },
  });
  return count >= max;
}

export async function recordVoiceRequest(userId: string, kind: VoiceRequestKind) {
  await prisma.voiceRequest.create({ data: { userId, kind } });
}