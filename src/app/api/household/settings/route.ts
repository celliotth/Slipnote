import { z } from "zod";
import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api";
import { requireApiAuth } from "@/lib/auth/guard";

const patchSchema = z.object({
  timeZone: z.string().min(1).max(80).optional(),
  dailyPrintEnabled: z.boolean().optional(),
  dailyPrintTime: z
    .string()
    .regex(/^\d{2}:\d{2}$/)
    .optional(),
  dailyPrintMode: z.enum(["FAMILY", "PER_PERSON"]).optional(),
  homeCidrs: z.string().max(500).optional(),
  homePublicIps: z.string().max(500).optional(),
  presenceStaleMinutes: z.number().int().min(5).max(120).optional(),
  weatherEnabled: z.boolean().optional(),
  weatherLat: z.number().min(-90).max(90).nullable().optional(),
  weatherLon: z.number().min(-180).max(180).nullable().optional(),
  weatherPlace: z.string().max(120).nullable().optional(),
  quoteEnabled: z.boolean().optional(),
  verseEnabled: z.boolean().optional(),
  verseBundle: z.enum(["KJV", "WEB"]).optional(),
  theme: z.enum(["warm", "slate", "forest"]).optional(),
  setupCompleted: z.boolean().optional(),
});

export async function GET() {
  const auth = await requireApiAuth();
  if ("error" in auth && auth.error) return auth.error;
  const household = await prisma.household.findUnique({
    where: { id: auth.session!.householdId },
    select: {
      timeZone: true,
      dailyPrintEnabled: true,
      dailyPrintTime: true,
      dailyPrintMode: true,
      homeCidrs: true,
      homePublicIps: true,
      presenceStaleMinutes: true,
      weatherEnabled: true,
      weatherLat: true,
      weatherLon: true,
      weatherPlace: true,
      quoteEnabled: true,
      verseEnabled: true,
      verseBundle: true,
      theme: true,
      setupCompleted: true,
      name: true,
    },
  });
  if (!household) return jsonError("Not found", 404);
  return jsonOk({ household });
}

export async function PATCH(req: Request) {
  const auth = await requireApiAuth(true);
  if ("error" in auth && auth.error) return auth.error;
  const parsed = patchSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError("Invalid settings", 400);

  const household = await prisma.household.update({
    where: { id: auth.session!.householdId },
    data: parsed.data,
    select: {
      timeZone: true,
      dailyPrintEnabled: true,
      dailyPrintTime: true,
      dailyPrintMode: true,
      homeCidrs: true,
      homePublicIps: true,
      presenceStaleMinutes: true,
      weatherEnabled: true,
      weatherLat: true,
      weatherLon: true,
      weatherPlace: true,
      quoteEnabled: true,
      verseEnabled: true,
      verseBundle: true,
      theme: true,
      setupCompleted: true,
      name: true,
    },
  });
  return jsonOk({ household });
}