import { formatNoteReceipt, type SurpriseTemplateId } from "@slipnote/print-engine";
import { prisma } from "@/lib/db";
import { enqueueReceipt } from "@/lib/print/service";
import { defaultColumnsForWidth } from "@slipnote/config";
import { scheduledNoteDue } from "./due";
import { pushToUser } from "@/lib/push/send";
import { canReadNote } from "@/lib/visibility";
import { printSurpriseSlip, revealUrlFromSealed } from "@/lib/surprise/service";

export async function claimScheduledFire(
  scheduledNoteId: string,
  fireKey: string,
): Promise<boolean> {
  try {
    await prisma.scheduledNoteFire.create({
      data: { scheduledNoteId, fireKey },
    });
    return true;
  } catch {
    return false;
  }
}

export async function runScheduledNotes(now = new Date()): Promise<number> {
  const notes = await prisma.scheduledNote.findMany({
    where: { enabled: true },
    include: {
      author: { select: { household: { select: { timeZone: true } } } },
    },
  });

  let fired = 0;
  for (const note of notes) {
    const tz = note.author.household.timeZone;
    const { due, fireKey } = scheduledNoteDue({
      recurrence: note.recurrence,
      scheduledAt: note.scheduledAt,
      yearlyMonth: note.yearlyMonth,
      yearlyDay: note.yearlyDay,
      triggerTime: note.triggerTime,
      timeZone: tz,
      now,
    });
    if (!due || !fireKey) continue;

    const claimed = await claimScheduledFire(note.id, fireKey);
    if (!claimed) continue;

    const householdId = note.householdId;
    const printer = await prisma.printer.findFirst({
      where: { householdId, enabled: true },
      orderBy: { createdAt: "asc" },
    });
    const columns = printer?.columns ?? defaultColumnsForWidth(80);

    if (note.doPrint) {
      const surprise = await prisma.surpriseNote.findFirst({
        where: { scheduledNoteId: note.id },
      });
      if (surprise) {
        const revealUrl = revealUrlFromSealed(surprise.revealTokenCiphertext);
        await printSurpriseSlip(householdId, surprise.id, revealUrl, {
          template: surprise.template as SurpriseTemplateId,
          teaser: surprise.teaser,
        });
      } else {
        const receipt = await formatNoteReceipt({
          template: note.template as "love" | "reminder" | "shopping",
          title: note.title,
          body: note.body,
          columns,
        });
        await enqueueReceipt(
          householdId,
          printer?.id ?? null,
          note.title?.trim() || "Scheduled note",
          receipt,
        );
      }
    }

    if (note.doPush && note.recipientId) {
      const viewerId = note.recipientId;
      const canRead = canReadNote(
        { visibility: note.visibility, authorId: note.authorId },
        viewerId,
      );
      if (canRead) {
        await pushToUser(note.recipientId, {
          title: note.title?.trim() || "Scheduled note",
          body: note.body.slice(0, 240),
          url: `/notes`,
        }).catch(() => undefined);
      }
    }

    if (note.recurrence === "ONCE") {
      await prisma.scheduledNote.update({
        where: { id: note.id },
        data: { enabled: false },
      });
    }

    fired++;
  }
  return fired;
}