import { z } from "zod";
import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api";
import { requireApiAuth } from "@/lib/auth/guard";
import { encryptAtRest } from "@/lib/crypto/secrets";
import crypto from "node:crypto";

export async function GET() {
  const auth = await requireApiAuth();
  if ("error" in auth && auth.error) return auth.error;
  const email = await prisma.inboundEmailConfig.findUnique({
    where: { householdId: auth.session!.householdId },
  });
  const sms = await prisma.inboundSmsConfig.findUnique({
    where: { householdId: auth.session!.householdId },
  });
  return jsonOk({
    email: email ? { enabled: email.enabled, allowlist: email.allowlist } : null,
    sms: sms ? { enabled: sms.enabled, allowlist: sms.allowlist } : null,
  });
}

const patchSchema = z.object({
  channel: z.enum(["email", "sms"]),
  enabled: z.boolean(),
  allowlist: z.string().max(1000),
  rotateSecret: z.boolean().optional(),
});

export async function PATCH(req: Request) {
  const auth = await requireApiAuth(true);
  if ("error" in auth && auth.error) return auth.error;
  const parsed = patchSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError("Invalid config", 400);

  const secret = crypto.randomBytes(24).toString("hex");
  const ciphertext = encryptAtRest(secret);

  if (parsed.data.channel === "email") {
    await prisma.inboundEmailConfig.upsert({
      where: { householdId: auth.session!.householdId },
      create: {
        householdId: auth.session!.householdId,
        enabled: parsed.data.enabled,
        allowlist: parsed.data.allowlist,
        webhookSecretCiphertext: ciphertext,
      },
      update: {
        enabled: parsed.data.enabled,
        allowlist: parsed.data.allowlist,
        ...(parsed.data.rotateSecret ? { webhookSecretCiphertext: ciphertext } : {}),
      },
    });
    return jsonOk({ rotatedSecret: parsed.data.rotateSecret ? secret : undefined });
  }

  await prisma.inboundSmsConfig.upsert({
    where: { householdId: auth.session!.householdId },
    create: {
      householdId: auth.session!.householdId,
      enabled: parsed.data.enabled,
      allowlist: parsed.data.allowlist,
      webhookSecretCiphertext: ciphertext,
    },
    update: {
      enabled: parsed.data.enabled,
      allowlist: parsed.data.allowlist,
      ...(parsed.data.rotateSecret ? { webhookSecretCiphertext: ciphertext } : {}),
    },
  });
  return jsonOk({ rotatedSecret: parsed.data.rotateSecret ? secret : undefined });
}