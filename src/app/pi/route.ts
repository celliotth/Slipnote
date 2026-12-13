import fs from "node:fs/promises";
import path from "node:path";
import { serverOrigin } from "@/lib/hub/server-origin";

/**
 * The Raspberry Pi setup script with this server's address filled in, so the line to type on the
 * Pi is short: curl -fsSL http://SERVER/pi | sudo bash
 */
export async function GET(req: Request) {
  const origin = serverOrigin(req);
  const script = await fs.readFile(path.join(/* turbopackIgnore: true */ process.cwd(), "public", "pi", "slipnote-tv-setup.sh"), "utf8");
  const body = origin
    ? script.replace('SLIPNOTE_SERVER="${SLIPNOTE_SERVER:-}"', `SLIPNOTE_SERVER="\${SLIPNOTE_SERVER:-${origin}}"`)
    : script;
  return new Response(body, {
    headers: { "Content-Type": "text/x-shellscript; charset=utf-8", "Cache-Control": "no-store" },
  });
}
