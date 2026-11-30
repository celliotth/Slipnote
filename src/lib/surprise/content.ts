import { encryptAtRest, decryptAtRest } from "@/lib/crypto/secrets";

export interface SurprisePayload {
  title?: string | null;
  body: string;
  voiceTranscript?: string | null;
  photoBase64?: string | null;
}

export function sealSurprisePayload(payload: SurprisePayload): string {
  return encryptAtRest(JSON.stringify(payload));
}

export function openSurprisePayload(ciphertext: string): SurprisePayload {
  return JSON.parse(decryptAtRest(ciphertext)) as SurprisePayload;
}