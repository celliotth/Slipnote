import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { voiceConfig } from "@/config/voice";

export async function transcribeAudioBuffer(
  buffer: Buffer,
  filename: string,
  mime: string,
): Promise<string> {
  if (!voiceConfig.transcribe.enabled) {
    throw new Error(
      "Transcription is not configured. Start the whisper profile or set SLIPNOTE_TRANSCRIBE_URL.",
    );
  }

  const tmp = path.join(os.tmpdir(), `slipnote-${Date.now()}-${filename}`);
  await fs.writeFile(tmp, buffer);
  try {
    const base = voiceConfig.transcribe.baseUrl.replace(/\/$/, "");
    const url = base.includes("/audio/transcriptions")
      ? base
      : `${base}/v1/audio/transcriptions`;

    const form = new FormData();
    form.append(
      "file",
      new Blob([new Uint8Array(buffer)], { type: mime }),
      filename,
    );
    form.append("model", voiceConfig.transcribe.model);
    form.append("response_format", "json");

    const res = await fetch(url, {
      method: "POST",
      headers: voiceConfig.transcribe.apiKey
        ? { Authorization: `Bearer ${voiceConfig.transcribe.apiKey}` }
        : undefined,
      body: form,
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
    if (voiceConfig.deleteAudioAfterTranscribe) {
      await fs.unlink(tmp).catch(() => undefined);
    }
  }
}