import { prisma } from "@/lib/db";
import { jsonOk } from "@/lib/api";
import { requireApiAuth } from "@/lib/auth/guard";
import { appConfig } from "@/config/app";
import { readLog, readWorkerHeartbeat } from "@/lib/log";

export async function GET() {
  const auth = await requireApiAuth();
  if ("error" in auth && auth.error) return auth.error;
  const householdId = auth.session!.householdId;

  const [printers, jobs] = await Promise.all([
    prisma.printer.findMany({ where: { householdId }, orderBy: { createdAt: "asc" } }),
    prisma.printJob.findMany({
      where: { householdId },
      orderBy: { createdAt: "desc" },
      take: 12,
      include: { printer: { select: { name: true, host: true, port: true } } },
    }),
  ]);

  const hb = readWorkerHeartbeat();
  const ageSeconds = hb ? Math.max(0, Math.round((Date.now() - new Date(hb.lastTickAt).getTime()) / 1000)) : null;
  const enabled = printers.filter((p) => p.enabled);

  return jsonOk({
    worker: {
      state: !hb ? "unknown" : ageSeconds! <= 30 ? "running" : "stopped",
      lastSeenSecondsAgo: ageSeconds,
      startedAt: hb?.startedAt ?? null,
    },
    printMode: appConfig.printDevMode,
    printers: printers.map((p) => ({
      id: p.id,
      name: p.name,
      host: p.host,
      port: p.port,
      enabled: p.enabled,
      isDefault: enabled[0]?.id === p.id,
    })),
    jobs: jobs.map((j) => ({
      id: j.id,
      label: j.label,
      status: j.status,
      attempts: j.attempts,
      nextAttemptAt: j.nextAttemptAt,
      error: j.error,
      createdAt: j.createdAt,
      printer: j.printer ? `${j.printer.name} (${j.printer.host}:${j.printer.port})` : null,
    })),
    log: readLog(300),
  });
}
