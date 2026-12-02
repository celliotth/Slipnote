import { formatSurpriseRevealReceipt, type SurpriseTemplateId } from "@slipnote/print-engine";
import type { SurpriseAccess } from "@prisma/client";
import { prisma } from "@/lib/db";
import { defaultColumnsForWidth } from "@slipnote/config";
import { enqueueReceipt } from "@/lib/print/service";
import { knownBaseUrl } from "@/lib/known-origin";
import { logEvent } from "@/lib/log";
import { encryptAtRest, decryptAtRest } from "@/lib/crypto/secrets";
import { sealSurprisePayload, type SurprisePayload } from "./content";
import { generateSurpriseTokenPlain, surpriseTokenLookup } from "./token";

export function surpriseRevealUrl(plainToken: string): string {
  const base = knownBaseUrl();
  const path = `/reveal/${encodeURIComponent(plainToken)}`;
  return base ? `${base}${path}` : path;
}

export async function createSurpriseNote(input: {
  householdId: string;
  senderId: string;
  recipientId?: string | null;
  payload: SurprisePayload;
  template?: SurpriseTemplateId;
  teaser?: string;
  accessMode?: SurpriseAccess;
  unlockAt?: Date | null;
  expiresAt?: Date | null;
  oneTimeView?: boolean;
  scheduledNoteId?: string | null;
  printNow?: boolean;
}): Promise<{ id: string; plainToken: string; revealUrl: string; printed: boolean }> {
  const plainToken = generateSurpriseTokenPlain();
  const tokenLookup = surpriseTokenLookup(plainToken);
  const revealUrl = surpriseRevealUrl(plainToken);

  const note = await prisma.surpriseNote.create({
    data: {
      householdId: input.householdId,
      senderId: input.senderId,
      recipientId: input.recipientId ?? null,
      tokenLookup,
      revealTokenCiphertext: encryptAtRest(plainToken),
      bodyCiphertext: sealSurprisePayload(input.payload),
      template: input.template ?? "love",
      teaser: input.teaser?.trim() || "Scan me ❤️",
      accessMode: input.accessMode ?? "LINK_ANYONE",
      unlockAt: input.unlockAt ?? null,
      expiresAt: input.expiresAt ?? null,
      oneTimeView: input.oneTimeView ?? false,
      scheduledNoteId: input.scheduledNoteId ?? null,
    },
  });

  let printed = false;
  if (input.printNow) {
    await printSurpriseSlip(input.householdId, note.id, revealUrl, {
      template: (input.template ?? "love") as SurpriseTemplateId,
      teaser: note.teaser,
    });
    printed = true;
  }

  return { id: note.id, plainToken, revealUrl, printed };
}

export function revealUrlFromSealed(revealTokenCiphertext: string): string {
  const plain = decryptAtRest(revealTokenCiphertext);
  return surpriseRevealUrl(plain);
}

export async function printSurpriseSlip(
  householdId: string,
  surpriseNoteId: string,
  revealUrl: string,
  meta: { template: SurpriseTemplateId; teaser: string },
): Promise<void> {
  if (!/^https?:\/\//.test(revealUrl)) {
    logEvent(
      "warn",
      "print",
      "The surprise note's QR code has no web address, so a phone cannot open it",
      "open Slipnote once from your phone or computer, or set Public URL in the container settings",
    );
  }
  const printer = await prisma.printer.findFirst({
    where: { householdId, enabled: true },
    orderBy: { createdAt: "asc" },
  });
  const columns = printer?.columns ?? defaultColumnsForWidth(80);
  const note = await prisma.surpriseNote.findUnique({
    where: { id: surpriseNoteId },
    select: { sender: { select: { name: true } }, recipient: { select: { name: true } } },
  });
  const receipt = await formatSurpriseRevealReceipt({
    template: meta.template,
    toName: note?.recipient?.name,
    fromName: note?.sender.name,
    teaser: meta.teaser,
    qrUrl: revealUrl,
    columns,
  });
  await enqueueReceipt(householdId, printer?.id ?? null, "Surprise note", receipt);
  await prisma.surpriseNote.update({
    where: { id: surpriseNoteId },
    data: { printedAt: new Date() },
  });
}