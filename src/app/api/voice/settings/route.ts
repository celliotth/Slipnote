import { z } from "zod";
import { jsonError, jsonOk } from "@/lib/api";
import { requireAdminApi } from "@/lib/auth/admin";
import { describeVoiceSettings, saveVoiceSettings } from "@/lib/voice/settings";
import { logEvent } from "@/lib/log";

const url = z.string().max(300).refine((v) => v === "" || /^https?:\/\//i.test(v.trim()), "An address starts with http:// or https://");

const updateSchema = z.object({
  transcribeUrl: url.optional(),
  transcribeKey: z.string().max(400).optional(),
  transcribeModel: z.string().max(120).optional(),
  llmUrl: url.optional(),
  llmKey: z.string().max(400).optional(),
  llmModel: z.string().max(120).optional(),
});

/** What is saved (never the keys, only whether one is saved). Admins only. */
export async function GET() {
  const auth = await requireAdminApi();
  if (auth.error) return auth.error;
  return jsonOk(await describeVoiceSettings(auth.session.householdId));
}

export async function PUT(req: Request) {
  const auth = await requireAdminApi(true);
  if (auth.error) return auth.error;
  const parsed = updateSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError(parsed.error.issues[0]?.message ?? "Check the addresses and try again", 400);
  await saveVoiceSettings(auth.session.householdId, parsed.data);
  logEvent("info", "voice", "Voice and AI settings were updated", "keys are stored encrypted");
  return jsonOk(await describeVoiceSettings(auth.session.householdId));
}
