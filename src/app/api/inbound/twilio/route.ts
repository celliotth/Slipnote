import { createHmac, timingSafeEqual } from "node:crypto";
import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api";
import { decryptAtRest } from "@/lib/crypto/secrets";
import { inboundRateLimited } from "@/lib/inbound/rate-limit";
import { inboundPrintMessage } from "@/lib/inbound/enqueue-print";

function verifyTwilio(authToken: string, url: string, params: URLSearchParams, signature: string): boolean {
  const sorted = [...params.entries()].sort(([a], [b]) => a.localeCompare(b));
  const data = url + sorted.map(([k, v]) => k + v).join("");
  const digest = createHmac("sha1", authToken).update(data).digest("base64");
  try {
    return timingSafeEqual(Buffer.from(digest), Buffer.from(signature));
  } catch {
    return false;
  }
}

export async function POST(req: Request) {
  if (process.env.SLIPNOTE_INBOUND_SMS_ENABLED !== "true") {
    return jsonError("Inbound SMS disabled", 404);
  }
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  if (inboundRateLimited(`twilio:${ip}`, 30)) return jsonError("Rate limited", 429);

  const raw = await req.text();
  const params = new URLSearchParams(raw);
  const from = params.get("From") ?? "";
  const body = (params.get("Body") ?? "").trim();
  const householdId = process.env.SLIPNOTE_INBOUND_DEFAULT_HOUSEHOLD ?? "";

  if (!householdId || !body) return jsonError("Bad request", 400);

  const cfg = await prisma.inboundSmsConfig.findUnique({ where: { householdId } });
  if (!cfg?.enabled) return jsonError("Not configured", 403);

  const allow = cfg.allowlist.split(/[,;\s]+/).map((s) => s.trim()).filter(Boolean);
  if (allow.length > 0 && !allow.some((n) => from.includes(n))) {
    return jsonError("Sender not allowed", 403);
  }

  const authToken = decryptAtRest(cfg.webhookSecretCiphertext);
  const sig = req.headers.get("x-twilio-signature") ?? "";
  const url = process.env.SLIPNOTE_PUBLIC_URL
    ? `${process.env.SLIPNOTE_PUBLIC_URL}/api/inbound/twilio`
    : new URL(req.url).toString();
  if (!verifyTwilio(authToken, url, params, sig)) {
    return jsonError("Invalid signature", 403);
  }

  await inboundPrintMessage(householdId, body, `SMS from ${from}`.slice(0, 80));
  return jsonOk({ ok: true });
}