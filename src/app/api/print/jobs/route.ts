import { prisma } from "@/lib/db";
import { jsonOk } from "@/lib/api";
import { requireApiAuth } from "@/lib/auth/guard";

export async function GET() {
  const auth = await requireApiAuth();
  if ("error" in auth && auth.error) return auth.error;
  const jobs = await prisma.printJob.findMany({
    where: { householdId: auth.session!.householdId },
    orderBy: { createdAt: "desc" },
    take: 50,
    select: {
      id: true,
      label: true,
      status: true,
      error: true,
      attempts: true,
      nextAttemptAt: true,
      createdAt: true,
      updatedAt: true,
      printerId: true,
      ephemeral: true,
      purgedAt: true,
      payloadPath: true,
    },
  });
  return jsonOk({
    jobs: jobs.map((j) => ({
      id: j.id,
      label: j.label,
      status: j.status,
      error: j.error,
      attempts: j.attempts,
      nextAttemptAt: j.nextAttemptAt,
      createdAt: j.createdAt,
      updatedAt: j.updatedAt,
      ephemeral: j.ephemeral,
      reprintable: Boolean(j.payloadPath) && !j.purgedAt,
    })),
  });
}