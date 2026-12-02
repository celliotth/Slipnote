import { z } from "zod";
import { diagnoseTcp } from "@slipnote/print-engine";
import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api";
import { requireApiAuth } from "@/lib/auth/guard";
import { logEvent } from "@/lib/log";

const schema = z.object({ printerId: z.string().min(1) });

/** Try to open a connection from the server to a saved printer and say exactly what happened. */
export async function POST(req: Request) {
  const auth = await requireApiAuth(true);
  if ("error" in auth && auth.error) return auth.error;
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError("Choose a printer", 400);

  const printer = await prisma.printer.findFirst({
    where: { id: parsed.data.printerId, householdId: auth.session!.householdId },
  });
  if (!printer) return jsonError("Printer not found", 404);

  const result = await diagnoseTcp(printer.host, printer.port);
  logEvent(
    result.ok ? "info" : "warn",
    "printer",
    `Connection check for ${printer.name} (${printer.host}:${printer.port}): ${result.ok ? "connected" : "failed"}`,
    result.ok ? `${result.ms} ms` : result.code,
  );
  return jsonOk(result);
}
