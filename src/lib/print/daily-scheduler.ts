import { prisma } from "@/lib/db";
import { shouldTriggerDailyPrint } from "./household-time";
import { enqueueReceipt } from "./service";
import { buildTodaySlipForHousehold, buildTodaySlipForUser } from "@/lib/calendar/today-bundle";
import { formatChoreSlipReceipt } from "@slipnote/print-engine";
import { choresForToday } from "@/lib/kids/profile-for-user";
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
      if (h.dailyPrintMode === "PER_PERSON") {
        const n = await queuePerPersonSlips(h.id, h.printers[0]?.id ?? null, localDate, columns, now);
        logEvent("info", "worker", `Queued ${n} daily slip${n === 1 ? "" : "s"} (one per person) for ${localDate}`);
      } else {
        const receipt = await buildTodaySlipForHousehold(h.id, columns, now);
        await enqueueReceipt(
          h.id,
          h.printers[0]?.id ?? null,
          `Daily today slip (${localDate})`,
          receipt,
        );
        logEvent("info", "worker", `Queued the daily slip for ${localDate}`);
      }
    } catch (err) {
      logEvent("error", "worker", `Could not build the daily slip for ${localDate}`, err instanceof Error ? err.message : String(err));
      continue;
    }
    queued++;
  }
  return queued;
}

/** One slip for each person (and a chore slip for each child who has no account of their own). */
export async function queuePerPersonSlips(
  householdId: string,
  printerId: string | null,
  localDate: string,
  columns: number | undefined,
  now: Date,
): Promise<number> {
  const [users, kids] = await Promise.all([
    prisma.user.findMany({ where: { householdId }, orderBy: { createdAt: "asc" }, select: { id: true, name: true } }),
    prisma.childProfile.findMany({ where: { householdId, userId: null }, orderBy: { createdAt: "asc" } }),
  ]);
  let n = 0;
  for (const u of users) {
    const receipt = await buildTodaySlipForUser(householdId, u.id, columns, now);
    await enqueueReceipt(householdId, printerId, `Daily slip for ${u.name} (${localDate})`, receipt);
    n++;
  }
  for (const k of kids) {
    const chores = (await choresForToday(k.id, householdId, now)).filter((c) => !c.done);
    if (chores.length === 0) continue;
    const receipt = formatChoreSlipReceipt({ childName: k.name, columns: columns ?? 48, chores: chores.map((c) => ({ title: c.title, points: c.points })) });
    await enqueueReceipt(householdId, printerId, `Chores for ${k.name} (${localDate})`, receipt);
    n++;
  }
  return n;
}
