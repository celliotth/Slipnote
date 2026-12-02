import { prisma } from "@/lib/db";
import { shouldTriggerDailyPrint } from "./household-time";
import { enqueueReceipt } from "./service";
import { buildTodaySlipForHousehold } from "@/lib/calendar/today-bundle";
import { logEvent } from "@/lib/log";

export async function claimDailyPrintSlot(
  householdId: string,
  localDate: string,
): Promise<boolean> {
  try {
    await prisma.dailyPrintLog.create({
      data: { householdId, localDate },
    });
    return true;
  } catch {
    return false;
  }
}

export async function runScheduledDailyPrints(now = new Date()): Promise<number> {
  const households = await prisma.household.findMany({
    where: { dailyPrintEnabled: true },
    include: {
      printers: { where: { enabled: true }, orderBy: { createdAt: "asc" }, take: 1 },
      dailyPrintLogs: {
        orderBy: { localDate: "desc" },
        take: 1,
        select: { localDate: true },
      },
    },
  });

  let queued = 0;
  for (const h of households) {
    const lastPrintedLocalDate = h.dailyPrintLogs[0]?.localDate ?? null;
    const { trigger, localDate } = shouldTriggerDailyPrint({
      enabled: h.dailyPrintEnabled,
      dailyPrintTime: h.dailyPrintTime,
      timeZone: h.timeZone,
      now,
      lastPrintedLocalDate,
    });
    if (!trigger) continue;

    const claimed = await claimDailyPrintSlot(h.id, localDate);
    if (!claimed) continue;

    const columns = h.printers[0]?.columns;
    try {
      const receipt = await buildTodaySlipForHousehold(h.id, columns, now);
      await enqueueReceipt(
        h.id,
        h.printers[0]?.id ?? null,
        `Daily today slip (${localDate})`,
        receipt,
      );
      logEvent("info", "worker", `Queued the daily slip for ${localDate}`);
    } catch (err) {
      logEvent("error", "worker", `Could not build the daily slip for ${localDate}`, err instanceof Error ? err.message : String(err));
      continue;
    }
    queued++;
  }
  return queued;
}