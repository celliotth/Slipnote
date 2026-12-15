import fs from "node:fs/promises";
import path from "node:path";
import { serverOrigin } from "@/lib/hub/server-origin";

/**
 * The Windows setup script with this server's address filled in, so the line to type is short:
 * irm http://SERVER/pi/windows | iex  (add ?undo=1 to take it off again).
 */
export async function GET(req: Request) {
  const origin = serverOrigin(req);
  const undo = new URL(req.url).searchParams.get("undo") === "1";
  const script = await fs.readFile(path.join(/* turbopackIgnore: true */ process.cwd(), "public", "pi", "slipnote-tv-windows.ps1"), "utf8");
  // serverOrigin only lets plain host characters through, so the address is safe inside '…'.
  const body = script
    .replace("$Server = '__SLIPNOTE_SERVER__'", () => `$Server = '${origin ?? ""}'`)
    .replace("$Undo = $false", () => `$Undo = $${undo ? "true" : "false"}`);
  return new Response(body, {
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
  });
}
