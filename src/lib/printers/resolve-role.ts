import { prisma } from "@/lib/db";
import type { PrinterRole } from "@prisma/client";

export async function resolvePrinterIdByRole(
  householdId: string,
  role: PrinterRole = "DEFAULT",
): Promise<string | null> {
  const byRole = await prisma.printer.findFirst({
    where: { householdId, enabled: true, role },
    orderBy: { createdAt: "asc" },
  });
  if (byRole) return byRole.id;
  const fallback = await prisma.printer.findFirst({
    where: { householdId, enabled: true },
    orderBy: { createdAt: "asc" },
  });
  return fallback?.id ?? null;
}