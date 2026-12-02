import { z } from "zod";
import { defaultColumnsForWidth } from "@slipnote/config";
import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api";
import { requireApiAuth } from "@/lib/auth/guard";
import { logEvent } from "@/lib/log";

export async function GET() {
  const auth = await requireApiAuth();
  if ("error" in auth && auth.error) return auth.error;
  const printers = await prisma.printer.findMany({
    where: { householdId: auth.session!.householdId },
    orderBy: { createdAt: "asc" },
  });
  return jsonOk({ printers });
}

const createSchema = z.object({
  name: z.string().min(1).max(80),
  host: z.string().min(1).max(120),
  port: z.number().int().min(1).max(65535).default(9100),
  paperWidthMm: z.union([z.literal(58), z.literal(80)]),
  columns: z.number().int().min(24).max(64).optional(),
  role: z.enum(["DEFAULT", "KITCHEN", "OFFICE"]).optional(),
});

export async function POST(req: Request) {
  const auth = await requireApiAuth(true);
  if ("error" in auth && auth.error) return auth.error;
  const parsed = createSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError("Invalid printer", 400);

  const columns =
    parsed.data.columns ?? defaultColumnsForWidth(parsed.data.paperWidthMm);

  // Saving the same address again updates that printer instead of adding a duplicate.
  const householdId = auth.session!.householdId;
  const same = await prisma.printer.findFirst({
    where: { householdId, host: parsed.data.host, port: parsed.data.port },
  });
  if (same) {
    const printer = await prisma.printer.update({
      where: { id: same.id },
      data: {
        name: parsed.data.name,
        paperWidthMm: parsed.data.paperWidthMm,
        columns,
        ...(parsed.data.role ? { role: parsed.data.role } : {}),
      },
    });
    logEvent("info", "printer", `Updated printer ${printer.name}`, `${printer.host}:${printer.port}`);
    return jsonOk({ printer });
  }

  const printer = await prisma.printer.create({
    data: {
      householdId,
      name: parsed.data.name,
      host: parsed.data.host,
      port: parsed.data.port,
      paperWidthMm: parsed.data.paperWidthMm,
      columns,
      role: parsed.data.role ?? "DEFAULT",
    },
  });
  logEvent("info", "printer", `Added printer ${printer.name}`, `${printer.host}:${printer.port}`);
  return jsonOk({ printer });
}