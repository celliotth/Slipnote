import fs from "node:fs";
import path from "node:path";
import { getPublicAppUrl } from "@/lib/public-url";

/**
 * The web address phones should open, for QR codes and links.
 * Order: the Public URL setting, else the address Slipnote was last opened with (kept on the data
 * volume so the background print worker knows it too).
 */

let memo: string | null = null;

function originFile(): string {
  return path.join(process.env.SLIPNOTE_LOG_DIR ?? "/data/logs", "origin.txt");
}

/** Pull "http://host:port" out of request headers, ignoring loopback and internal hosts. */
export function originFromHeaders(h: { get(name: string): string | null }): string | null {
  const host = (h.get("x-forwarded-host") ?? h.get("host") ?? "").split(",")[0]!.trim();
  if (!host) return null;
  if (/^(localhost|127\.|0\.0\.0\.0|\[::1\])/i.test(host)) return null;
  const proto = (h.get("x-forwarded-proto") ?? "http").split(",")[0]!.trim().toLowerCase();
  if (proto !== "http" && proto !== "https") return null;
  return `${proto}://${host}`;
}

/** Remember the address people use. Cheap: only touches the disk when it changes. */
export function rememberOrigin(origin: string | null): void {
  if (!origin || origin === memo) return;
  memo = origin;
  try {
    fs.mkdirSync(path.dirname(originFile()), { recursive: true });
    fs.writeFileSync(originFile(), origin);
  } catch {
    /* data folder not writable; the in-memory value still works for this process */
  }
}

function rememberedOrigin(): string | null {
  if (memo) return memo;
  try {
    const v = fs.readFileSync(originFile(), "utf8").trim();
    if (/^https?:\/\/\S+$/.test(v)) return (memo = v);
  } catch {
    /* none yet */
  }
  return null;
}

/** The address to put in QR codes and share links, or null if nothing is known yet. */
export function knownBaseUrl(): string | null {
  return getPublicAppUrl() ?? rememberedOrigin();
}
