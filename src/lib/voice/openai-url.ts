/**
 * Build the address of an OpenAI-compatible endpoint from whatever the user typed.
 *   http://whisper:8000            -> http://whisper:8000/v1/audio/transcriptions
 *   http://whisper:8000/v1         -> http://whisper:8000/v1/audio/transcriptions
 *   https://api.openai.com/v1      -> https://api.openai.com/v1/audio/transcriptions
 *   https://host/some/prefix/v1    -> https://host/some/prefix/v1/audio/transcriptions
 *   (a full .../audio/transcriptions address is used as it is)
 */
export function openAiUrl(base: string, tail: "/audio/transcriptions" | "/chat/completions" | "/models"): string {
  const trimmed = base.trim().replace(/\/+$/, "");
  if (trimmed.endsWith(tail)) return trimmed;
  let path = "";
  try {
    path = new URL(trimmed).pathname.replace(/\/+$/, "");
  } catch {
    return `${trimmed}${tail}`;
  }
  // Only a bare host (no path at all) needs /v1 added; servers with their own prefix are left alone.
  return path === "" ? `${trimmed}/v1${tail}` : `${trimmed}${tail}`;
}
