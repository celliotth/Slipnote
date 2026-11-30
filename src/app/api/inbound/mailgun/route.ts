import { timingSafeEqual, createHmac } from "node:crypto";
import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api";
import { decryptAtRest } from "@/lib/crypto/secrets";
import { inboundRateLimited } from "@/lib/inbound/rate-limit";
import { emailAllowed } from "@/lib/inbound/allowlist";
import { inboundPrintMessage } from "@/lib/inbound/enqueue-print";

function verifyMailgun(secret: string, timestamp: string, token: string, signature: string): boolean {
  const digest = createHmac("sha256", secret).update(`${timestamp}${token}`).digest("hex");
  try {
    return timingSafeEqual(Buffer.from(digest), Buffer.from(signature));
  } catch {
    return false;
  }
}

export async function POST(req: Request) {
  if (process.env.SLIPNOTE_INBOUND_EMAIL_ENABLED !== "true") {
    return jsonError("Inbound email disabled", 404);
  }
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  if (inboundRateLimited(`mailgun:${ip}`, 30)) return jsonError("Rate limited", 429);

  const form = await req.formData();
  const timestamp = String(form.get("timestamp") ?? "");
  const token = String(form.get("token") ?? "");
  const signature = String(form.get("signature") ?? "");
  const sender = String(form.get("sender") ?? form.get("From") ?? "");
  const subject = String(form.get("subject") ?? "Email");
  const body = String(form.get("stripped-text") ?? form.get("body-plain") ?? "").trim();
  const householdId = String(form.get("X-Household-Id") ?? process.env.SLIPNOTE_INBOUND_DEFAULT_HOUSEHOLD ?? "");

  if (!householdId || !body) return jsonError("Bad request", 400);

  const cfg = await prisma.inboundEmailConfig.findUnique({ where: { householdId } });
  if (!cfg?.enabled) return jsonError("Not configured", 403);
  if (!emailAllowed(cfg.allowlist, sender)) return jsonError("Sender not allowed", 403);

  const secret = decryptAtRest(cfg.webhookSecretCiphertext);
  if (!verifyMailgun(secret, timestamp, token, signature)) {
    return jsonError("Invalid signature", 403);
  }

  await inboundPrintMessage(householdId, body, `Email: ${subject}`.slice(0, 80));
  return jsonOk({ ok: true });
}