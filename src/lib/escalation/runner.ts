import { prisma } from "@/lib/db";
import { enqueueReceipt } from "@/lib/print/service";
import { resolvePrintColumns } from "@/lib/calendar/today-bundle";
import { formatTodoItemReceipt } from "@slipnote/print-engine";
import { pushToHousehold } from "@/lib/push/send";
import { escalationDue } from "./due";
import { TodoStatus } from "@prisma/client";

async function claimFire(ruleId: string, fireKey: string): Promise<boolean> {
  try {
    await prisma.todoEscalationFire.create({ data: { ruleId, fireKey } });
    return true;
  } catch {
    return false;
  }
}

export async function runTodoEscalations(now = new Date()): Promise<number> {
  const rules = await prisma.todoEscalationRule.findMany({
    where: { enabled: true },
    include: { household: true, todoItem: true, list: { include: { items: true } } },
  });
  let fired = 0;
  for (const rule of rules) {
    const { due, fireKey } = escalationDue({
      enabled: rule.enabled,
      localTime: rule.localTime,
      timeZone: rule.household.timeZone,
      now,
    });
    if (!due) continue;
    const claimed = await claimFire(rule.id, fireKey);
    if (!claimed) continue;

    const items = rule.todoItem
      ? rule.todoItem.status !== TodoStatus.DONE
        ? [rule.todoItem]
        : []
      : (rule.list?.items ?? []).filter((i) => i.status !== TodoStatus.DONE);

    if (items.length === 0) continue;

    if (rule.doPush) {
      await pushToHousehold(rule.householdId, {
        title: "Todo reminder",
        body: items
          .slice(0, 3)
          .map((i) => i.title)
          .join(" · "),
        url: "/board",
      });
    }

    if (rule.doPrint) {
      const columns = await resolvePrintColumns(rule.householdId);
      const receipt = formatTodoItemReceipt({
        subtitle: "Escalation reminder",
        columns,
        items: items.map((i) => ({ title: i.title, done: false, dueAt: i.dueAt })),
      });
      await enqueueReceipt(rule.householdId, null, "Todo escalation", receipt);
    }
    fired++;
  }
  return fired;
}