import { formatNoteReceipt } from "@slipnote/print-engine";
import { defaultColumnsForWidth } from "@slipnote/config";
import type { BitonalImage } from "@slipnote/print-engine";
import { prisma } from "@/lib/db";
import { decideNoteDelivery, type SendOverride } from "@/lib/delivery/decide";
import { resolveRecipientHomeAway } from "@/lib/presence/resolve";
import { enqueueReceipt } from "@/lib/print/service";
import { pushToUser } from "@/lib/push/send";

export async function sendNoteToPartner(input: {
  householdId: string;
  senderId: string;
  recipientId: string;
  title?: string | null;
  body: string;
  template: string;
  deliveryOverride?: SendOverride | null;
  photoImage?: BitonalImage | null;
  requestIp: string | null;
}): Promise<{ sentNoteId: string; printed: boolean; pushSent: number }> {
  const recipient = await prisma.user.findFirst({
    where: { id: input.recipientId, householdId: input.householdId },
  });
  if (!recipient) throw new Error("Recipient not found");

  const homeAway = await resolveRecipientHomeAway(input.recipientId, input.requestIp);
  const decision = decideNoteDelivery({
    recipientMode: recipient.deliveryMode,
    recipientHomeAway: homeAway,
    senderOverride: input.deliveryOverride ?? undefined,
  });

  const sent = await prisma.sentNote.create({
    data: {
      householdId: input.householdId,
      senderId: input.senderId,
      recipientId: input.recipientId,
      title: input.title,
      body: input.body,
      template: input.template,
      deliveryOverride: input.deliveryOverride ?? undefined,
    },
  });

  let printed = false;
  if (decision.print) {
    const printer = await prisma.printer.findFirst({
      where: { householdId: input.householdId, enabled: true },
      orderBy: { createdAt: "asc" },
    });
    const columns = printer?.columns ?? defaultColumnsForWidth(80);
    const receipt = await formatNoteReceipt({
      template: input.template as "love" | "reminder" | "shopping",
      title: input.title,
      body: input.body,
      columns,
      logoImage: input.photoImage ?? null,
    });
    await enqueueReceipt(
      input.householdId,
      printer?.id ?? null,
      input.title ?? "Note for you",
      receipt,
    );
    printed = true;
    await prisma.sentNote.update({ where: { id: sent.id }, data: { printed: true } });
  }

  let pushSent = 0;
  if (decision.notify) {
    const sender = await prisma.user.findUnique({
      where: { id: input.senderId },
      select: { name: true },
    });
    pushSent = await pushToUser(input.recipientId, {
      title: sender?.name ? `Note from ${sender.name}` : "New note",
      body:
        decision.pushKind === "printer_hint"
          ? "You have a note — go check the printer"
          : input.body.slice(0, 240),
      url: `/sent/${sent.id}`,
    });
  }

  return { sentNoteId: sent.id, printed, pushSent };
}