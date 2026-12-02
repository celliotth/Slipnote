import { voiceConfig } from "@/config/voice";
import { mergeVoice, type ResolvedVoice, type StoredVoice } from "./merge";
import { prisma } from "@/lib/db";
import { decryptAtRest, encryptAtRest } from "@/lib/crypto/secrets";

function safeDecrypt(value: string): string {
  if (!value) return "";
  try {
    return decryptAtRest(value);
  } catch {
    return "";
  }
}

export async function loadStoredVoice(householdId?: string): Promise<StoredVoice | null> {
  const row = householdId
    ? await prisma.voiceSettings.findUnique({ where: { householdId } })
    : await prisma.voiceSettings.findFirst();
  if (!row) return null;
  return {
    transcribeUrl: row.transcribeUrl,
    transcribeKey: safeDecrypt(row.transcribeKey),
    transcribeModel: row.transcribeModel,
    llmUrl: row.llmUrl,
    llmKey: safeDecrypt(row.llmKey),
    llmModel: row.llmModel,
  };
}

/** The speech-to-text and AI settings in effect right now. */
export async function resolveVoice(householdId?: string): Promise<ResolvedVoice> {
  return mergeVoice(await loadStoredVoice(householdId), voiceConfig);
}

export interface VoiceSettingsUpdate {
  transcribeUrl?: string;
  /** Leave out to keep the saved key, send "" to remove it. */
  transcribeKey?: string;
  transcribeModel?: string;
  llmUrl?: string;
  llmKey?: string;
  llmModel?: string;
}

export async function saveVoiceSettings(householdId: string, update: VoiceSettingsUpdate): Promise<void> {
  const data: Record<string, string> = {};
  for (const k of ["transcribeUrl", "transcribeModel", "llmUrl", "llmModel"] as const) {
    if (update[k] !== undefined) data[k] = update[k]!.trim();
  }
  for (const k of ["transcribeKey", "llmKey"] as const) {
    if (update[k] !== undefined) data[k] = update[k] === "" ? "" : encryptAtRest(update[k]!.trim());
  }
  await prisma.voiceSettings.upsert({ where: { householdId }, create: { householdId, ...data }, update: data });
}

/** What the settings form shows. Never includes a key, only whether one is saved. */
export async function describeVoiceSettings(householdId: string) {
  const row = await prisma.voiceSettings.findUnique({ where: { householdId } });
  const eff = mergeVoice(await loadStoredVoice(householdId), voiceConfig);
  return {
    transcribe: { url: row?.transcribeUrl ?? "", model: row?.transcribeModel ?? "", hasKey: Boolean(row?.transcribeKey), source: eff.transcribe.source, effectiveModel: eff.transcribe.model },
    llm: { url: row?.llmUrl ?? "", model: row?.llmModel ?? "", hasKey: Boolean(row?.llmKey), source: eff.llm.source, effectiveModel: eff.llm.model },
  };
}

export { mergeVoice } from "./merge";
export type { ResolvedVoice, ServiceConfig, StoredVoice } from "./merge";
