import { z } from "zod";
import { jsonError, jsonOk } from "@/lib/api";
import { requireApiAuth } from "@/lib/auth/guard";
import { scanSubnet9100 } from "@/lib/setup/subnet-scan";

const schema = z.object({
  subnetPrefix: z.string().regex(/^\d{1,3}(\.\d{1,3}){2}$/),
  maxHosts: z.number().int().min(1).max(64).default(32),
});

export async function POST(req: Request) {
  const auth = await requireApiAuth(true);
  if ("error" in auth && auth.error) return auth.error;
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError("Invalid scan", 400);
  const hosts = await scanSubnet9100(parsed.data.subnetPrefix, parsed.data.maxHosts);
  return jsonOk({ hosts, port: 9100 });
}