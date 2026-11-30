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
      createdAt: true,
      updatedAt: true,
      printerId: true,
    },
  });
  return jsonOk({ jobs });
}