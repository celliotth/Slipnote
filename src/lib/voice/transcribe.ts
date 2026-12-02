import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { resolveVoice } from "./settings";
import { openAiUrl } from "./openai-url";

export async function transcribeAudioBuffer(
  buffer: Buffer,
  filename: string,
  mime: string,
): Promise<string> {
  const voice = await resolveVoice();
  if (!voice.transcribe.enabled) {
    throw new Error("Speech to text is not set up. An admin can set it up under More, Troubleshooting, Voice notes and AI.");
  }

  const tmp = path.join(os.tmpdir(), `slipnote-${Date.now()}-${filename}`);
  await fs.writeFile(tmp, buffer);
  try {
    const url = openAiUrl(voice.transcribe.baseUrl, "/audio/transcriptions");

    const form = new FormData();
    form.append(
      "file",
      new Blob([new Uint8Array(buffer)], { type: mime }),
      filename,
    );
    form.append("model", voice.transcribe.model);
    form.append("response_format", "json");

    const res = await fetch(url, {
      method: "POST",
      headers: voice.transcribe.apiKey
        ? { Authorization: `Bearer ${voice.transcribe.apiKey}` }
        : undefined,
      body: form,
      signal: AbortSignal.timeout(120_000),
    });
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      throw new Error(`Transcription failed (${res.status}): ${text.slice(0, 200)}`);
    }
    const data = (await res.json()) as { text?: string };
    const text = data.text?.trim();
    if (!text) throw new Error("Empty transcription result");
    return text;
  } finally {
    if (voice.deleteAudioAfterTranscribe) {
      await fs.unlink(tmp).catch(() => undefined);
    }
  }
}