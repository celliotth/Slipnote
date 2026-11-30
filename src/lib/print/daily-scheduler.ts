import { formatTodoItemReceipt } from "@slipnote/print-engine";
import { defaultColumnsForWidth } from "@slipnote/config";
import { prisma } from "@/lib/db";
import { shouldTriggerDailyPrint } from "./household-time";
import { enqueueReceipt } from "./service";
import {
  fetchTodayOpenItemsForHousehold,
  todayRowsForReceipt,
} from "@/lib/todos/today-items";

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

    const rows = await fetchTodayOpenItemsForHousehold(h.id, now);
    const columns = h.printers[0]?.columns ?? defaultColumnsForWidth(80);
    const receipt = formatTodoItemReceipt({
      subtitle: `Today · ${localDate}`,
      columns,
      items: todayRowsForReceipt(rows),
    });
    await enqueueReceipt(
      h.id,
      h.printers[0]?.id ?? null,
      `Daily today slip (${localDate})`,
      receipt,
    );
    queued++;
  }
  return queued;
}