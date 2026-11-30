import { createTcpTransport } from "@slipnote/print-engine";
import { appConfig } from "@/config/app";
import { prisma } from "@/lib/db";
import { pushToHousehold } from "@/lib/push/send";
import { healthChanged, type PrinterHealthSnapshot } from "./health-transitions";

async function alertOnTransition(
  householdId: string,
  printerName: string,
  prev: PrinterHealthSnapshot,
  next: PrinterHealthSnapshot,
) {
  if (!healthChanged(prev, next)) return;
  if (next.offline && !prev.offline) {
    await pushToHousehold(householdId, {
      title: "Printer offline",
      body: `${printerName} is offline or unreachable.`,
      url: "/printer",
    });
  }
  if (next.paperOut && !prev.paperOut) {
    await pushToHousehold(householdId, {
      title: "Printer out of paper",
      body: `${printerName} reports the paper roll is empty.`,
      url: "/printer",
    });
  }
  if (next.paperLow && !prev.paperLow && !next.paperOut) {
    await pushToHousehold(householdId, {
      title: "Printer paper low",
      body: `${printerName} reports paper is running low.`,
      url: "/printer",
    });
  }
  if (!next.offline && prev.offline) {
    await pushToHousehold(householdId, {
      title: "Printer back online",
      body: `${printerName} is reachable again.`,
      url: "/printer",
    });
  }
}

export async function pollPrinterHealth(printerId: string): Promise<void> {
  const printer = await prisma.printer.findUnique({ where: { id: printerId } });
  if (!printer?.enabled) return;

  const prev: PrinterHealthSnapshot = {
    offline: printer.statusOffline,
    paperOut: printer.statusPaperOut,
    paperLow: printer.statusPaperLow,
  };

  let next: PrinterHealthSnapshot = { offline: true, paperOut: false, paperLow: false };

  if (appConfig.printDevMode === "file") {
    next = { offline: false, paperOut: false, paperLow: false };
  } else {
    const transport = createTcpTransport({ host: printer.host, port: printer.port });
    const status = transport.queryEscPosStatus ? await transport.queryEscPosStatus() : null;
    if (!status || status.unsupported) {
      const ok = transport.probe ? await transport.probe() : false;
      next = { offline: !ok, paperOut: false, paperLow: false };
    } else {
      next = {
        offline: status.offline,
        paperOut: status.paperOut,
        paperLow: status.paperLow,
      };
    }
  }

  await prisma.printer.update({
    where: { id: printerId },
    data: {
      statusOffline: next.offline,
      statusPaperOut: next.paperOut,
      statusPaperLow: next.paperLow,
      lastHealthCheckAt: new Date(),
    },
  });

  await alertOnTransition(printer.householdId, printer.name, prev, next);
}

export async function runPrinterHealthPolls(): Promise<number> {
  const printers = await prisma.printer.findMany({
    where: { enabled: true },
    select: { id: true },
  });
  let n = 0;
  for (const p of printers) {
    try {
      await pollPrinterHealth(p.id);
      n++;
    } catch {
      /* avoid logging host details */
    }
  }
  return n;
}

export async function incrementPaperUsage(printerId: string): Promise<void> {
  const printer = await prisma.printer.update({
    where: { id: printerId },
    data: { paperUsageCounter: { increment: 1 } },
  });
  if (
    printer.lowPaperThreshold != null &&
    printer.paperUsageCounter === printer.lowPaperThreshold
  ) {
    await pushToHousehold(printer.householdId, {
      title: "Restock printer paper",
      body: `${printer.name}: ${printer.paperUsageCounter} prints since last restock (threshold ${printer.lowPaperThreshold}).`,
      url: "/settings",
    });
  }
}