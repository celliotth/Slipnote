import { prisma } from "@/lib/db";
import { verifyApiToken, parseScopes } from "./token";

export async function resolveIntegrationAuth(req: Request) {
  const header = req.headers.get("authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  if (!token) return null;

  const records = await prisma.apiToken.findMany({ take: 50, orderBy: { createdAt: "desc" } });
  for (const row of records) {
    if (await verifyApiToken(token, row.tokenHash)) {
      await prisma.apiToken.update({
        where: { id: row.id },
        data: { lastUsedAt: new Date() },
      });
      return { householdId: row.householdId, scopes: parseScopes(row.scopes), tokenId: row.id };
    }
  }
  return null;
}

export function scopeAllowed(scopes: Set<string>, required: string): boolean {
  return scopes.has(required);
}