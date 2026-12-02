import { requireApiAuth } from "@/lib/auth/guard";
import { readLog } from "@/lib/log";

/** The activity log as a plain-text file, oldest first, for sharing when asking for help. */
export async function GET() {
  const auth = await requireApiAuth();
  if ("error" in auth && auth.error) return auth.error;
  const lines = readLog(2000)
    .reverse()
    .map((e) => `${e.t} ${e.level.toUpperCase().padEnd(5)} [${e.source}] ${e.message}${e.detail ? ` (${e.detail})` : ""}`);
  return new Response(`${lines.join("\n")}\n`, {
    headers: {
      "content-type": "text/plain; charset=utf-8",
      "content-disposition": 'attachment; filename="slipnote-log.txt"',
      "cache-control": "no-store",
    },
  });
}
