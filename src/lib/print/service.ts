import fs from "node:fs/promises";
import path from "node:path";
import {
  createFileTransport,
  createTcpTransport,
  processPrintJob,
  receiptToEscPos,
  type ReceiptBuildResult,
} from "@slipnote/print-engine";
import { appConfig } from "@/config/app";
import { prisma } from "@/lib/db";
import { PrintJobStatus, type PrinterRole } from "@prisma/client";
import { incrementPaperUsage } from "./printer-health";
import { resolvePrinterIdByRole } from "@/lib/printers/resolve-role";
import { logEvent } from "@/lib/log";
import { alertSlipHeld } from "./held-alert";
import { MAX_TRIES, describeDelay, stateAfterFailure } from "./retry-policy";

const PAYLOAD_DIR = process.env.SLIPNOTE_PRINT_PAYLOAD_DIR ?? "/data/print-jobs";

export async function enqueueReceipt(
  householdId: string,
  printerId: string | null,
  label: string,
  receipt: ReceiptBuildResult,
  options?: { ephemeral?: boolean; printerRole?: PrinterRole },
): Promise<string> {
  const payload = receiptToEscPos(receipt);
  await fs.mkdir(PAYLOAD_DIR, { recursive: true });
  const jobId = `job_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const payloadPath = path.join(PAYLOAD_DIR, `${jobId}.bin`);
  await fs.writeFile(payloadPath, payload);

  let resolvedPrinterId = printerId;
  if (!resolvedPrinterId && options?.printerRole) {
    resolvedPrinterId = await resolvePrinterIdByRole(householdId, options.printerRole);
  }
  if (!resolvedPrinterId && /shopping/i.test(label)) {
    resolvedPrinterId = await resolvePrinterIdByRole(householdId, "KITCHEN");
  }

  const job = await prisma.printJob.create({
    data: {
      id: jobId,
      householdId,
      printerId: resolvedPrinterId ?? undefined,
      label,
      payloadPath,
      status: PrintJobStatus.QUEUED,
      ephemeral: options?.ephemeral ?? false,
    },
  });
  logEvent("info", "print", `Queued "${label}"`, resolvedPrinterId ? `printer ${resolvedPrinterId}` : "default printer");
  return job.id;
}

async function purgeEphemeralJobFile(job: { id: string; payloadPath: string | null }) {
  if (!job.payloadPath) return;
  try {
    await fs.unlink(job.payloadPath);
  } catch {
    /* already gone */
  }
  await prisma.printJob.update({
    where: { id: job.id },
    data: { payloadPath: null, purgedAt: new Date() },
  });
}

export async function runDuePrintJobs(limit = 10): Promise<number> {
  const now = new Date();
  // A slip that has used all its tries is held until someone restarts it (this also covers jobs
  // that failed before holding existed).
  await prisma.printJob.updateMany({
    where: { status: PrintJobStatus.FAILED, attempts: { gte: MAX_TRIES } },
    data: { status: PrintJobStatus.HELD, nextAttemptAt: null },
  });

  const jobs = await prisma.printJob.findMany({
    where: {
      OR: [
        { status: PrintJobStatus.QUEUED },
        // failed once or twice: wait out the 1 / 3 minute delay
        { status: PrintJobStatus.FAILED, nextAttemptAt: { lte: now } },
        { status: PrintJobStatus.FAILED, nextAttemptAt: null, attempts: { lt: MAX_TRIES } },
      ],
    },
    include: { printer: true, household: { include: { printers: { where: { enabled: true }, orderBy: { createdAt: "asc" } } } } },
    orderBy: { createdAt: "asc" },
    take: limit,
  });

  let processed = 0;
  for (const job of jobs) {
    const printer =
      job.printer ??
      job.household.printers.find((p) => p.enabled) ??
      null;
    if (!printer && appConfig.printDevMode === "disabled") {
      const next = stateAfterFailure(job.attempts + 1);
      logEvent("error", "print", `Cannot print "${job.label}": no printer is set up`, "add one in Settings");
      await prisma.printJob.update({
        where: { id: job.id },
        data: {
          status: next.status,
          nextAttemptAt: next.nextAttemptAt,
          error: "No printer is set up. Add one in Settings, then restart this slip.",
          attempts: { increment: 1 },
        },
      });
      continue;
    }

    // Claim the job; skip it if it was cancelled since we loaded it.
    const claimed = await prisma.printJob.updateMany({
      where: { id: job.id, status: { in: [PrintJobStatus.QUEUED, PrintJobStatus.FAILED] } },
      data: { status: PrintJobStatus.PRINTING, attempts: { increment: 1 } },
    });
    if (claimed.count === 0) continue;

    const target =
      appConfig.printDevMode === "file"
        ? `test file ${appConfig.printDevFilePath}`
        : printer
          ? `${printer.name} (${printer.host}:${printer.port})`
          : "no printer";
    logEvent("info", "print", `Sending "${job.label}" to ${target}`, `attempt ${job.attempts + 1}`);

    try {
      const buf = await fs.readFile(job.payloadPath!);
      const transport =
        appConfig.printDevMode === "file"
          ? createFileTransport(appConfig.printDevFilePath)
          : appConfig.printDevMode === "tcp" && process.env.SLIPNOTE_PRINT_DEV_HOST
            ? createTcpTransport({
                host: process.env.SLIPNOTE_PRINT_DEV_HOST,
                port: Number(process.env.SLIPNOTE_PRINT_DEV_PORT ?? "9100"),
              })
            : createTcpTransport({ host: printer!.host, port: printer!.port });

      await processPrintJob(transport, {
        id: job.id,
        label: job.label,
        payload: buf,
      });

      await prisma.printJob.updateMany({
        where: { id: job.id, status: PrintJobStatus.PRINTING },
        data: { status: PrintJobStatus.DONE, error: null, nextAttemptAt: null },
      });
      logEvent("info", "print", `Printed "${job.label}"`, target);
      if (printer?.id) {
        await incrementPaperUsage(printer.id);
      }
      if (job.ephemeral && appConfig.purgeEphemeralPrintPayloads) {
        await purgeEphemeralJobFile(job);
      }
      processed++;
    } catch (err) {
      const message = err instanceof Error ? err.message : "Print failed";
      const next = stateAfterFailure(job.attempts + 1);
      await prisma.printJob.updateMany({
        where: { id: job.id, status: PrintJobStatus.PRINTING },
        data: { status: next.status, error: message, nextAttemptAt: next.nextAttemptAt },
      });
      if (next.status === "FAILED") {
        logEvent("error", "print", `Failed to print "${job.label}"; trying again in ${describeDelay(next.retryInMs)}`, message);
      } else {
        logEvent("error", "print", `"${job.label}" is on hold after ${MAX_TRIES} tries; restart it once the printer is fixed`, message);
        await alertSlipHeld(job.householdId, job.label).catch(() => undefined);
      }
    }
  }
  return processed;
}

/** Re-queue an existing payload (recent slips). */
export async function reprintExistingJob(householdId: string, jobId: string): Promise<string | null> {
  const job = await prisma.printJob.findFirst({
    where: { id: jobId, householdId },
  });
  if (!job?.payloadPath) return null;
  try {
    await fs.access(job.payloadPath);
  } catch {
    return null;
  }
  const buf = await fs.readFile(job.payloadPath);
  const newId = `job_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const payloadPath = path.join(PAYLOAD_DIR, `${newId}.bin`);
  await fs.writeFile(payloadPath, buf);
  const copy = await prisma.printJob.create({
    data: {
      id: newId,
      householdId,
      printerId: job.printerId,
      label: `${job.label} (reprint)`,
      payloadPath,
      status: PrintJobStatus.QUEUED,
    },
  });
  return copy.id;
}