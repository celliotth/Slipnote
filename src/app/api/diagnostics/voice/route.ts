import { jsonOk } from "@/lib/api";
import { requireApiAuth } from "@/lib/auth/guard";
import { checkAi, checkSpeech, voiceSummary } from "@/lib/voice/check";
import { logEvent } from "@/lib/log";

/** What is set up (no network calls, no keys). */
export async function GET() {
  const auth = await requireApiAuth();
  if ("error" in auth && auth.error) return auth.error;
  return jsonOk(await voiceSummary());
}

/** Try both connections and say what happened. */
export async function POST() {
  const auth = await requireApiAuth(true);
  if ("error" in auth && auth.error) return auth.error;
  const [speech, ai] = await Promise.all([checkSpeech(), checkAi()]);
  logEvent(speech.ok && ai.ok ? "info" : "warn", "voice", `Voice test: speech ${speech.configured ? (speech.ok ? "ok" : "failed") : "not set up"}, AI ${ai.configured ? (ai.ok ? "ok" : "failed") : "not set up"}`);
  return jsonOk({ speech, ai });
}
