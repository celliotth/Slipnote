import os from "node:os";
import mdns from "multicast-dns";
import { logEvent } from "@/lib/log";

type Question = { name: string; type: string };

/** Answer "where is slipnote.local?" with the server's address. Pure so it can be tested. */
export function answersFor(questions: Question[], hostname: string, ip: string) {
  const wanted = hostname.toLowerCase();
  const asked = questions.some((q) => q.name.toLowerCase() === wanted && (q.type === "A" || q.type === "ANY"));
  return asked ? [{ name: hostname, type: "A" as const, ttl: 120, data: ip }] : [];
}

function firstLanAddress(): string | null {
  for (const addrs of Object.values(os.networkInterfaces())) {
    for (const a of addrs ?? []) {
      if (a.family === "IPv4" && !a.internal) return a.address;
    }
  }
  return null;
}

/**
 * Optionally announce "<name>.local" on the home network, so people can type slipnote.local instead of an IP address.
 * Off unless SLIPNOTE_MDNS=true. Multicast does not cross Docker's default bridge network, so the container
 * must use host networking (or its own LAN address) for this to work.
 */
export function startMdnsAnnouncer(): (() => void) | null {
  if (process.env.SLIPNOTE_MDNS !== "true") return null;
  const label = (process.env.SLIPNOTE_MDNS_NAME || "slipnote").replace(/\.local$/i, "").replace(/[^a-zA-Z0-9-]/g, "");
  const hostname = `${label || "slipnote"}.local`;
  const ip = process.env.SLIPNOTE_MDNS_IP?.trim() || firstLanAddress();
  if (!ip) {
    logEvent("warn", "network", `Could not announce ${hostname}: no network address found`, "set SLIPNOTE_MDNS_IP to this server's address");
    return null;
  }
  try {
    const socket = mdns();
    socket.on("query", (query) => {
      const answers = answersFor(query.questions as Question[], hostname, ip);
      if (answers.length > 0) socket.respond({ answers });
    });
    socket.on("error", (err) => logEvent("warn", "network", `Announcing ${hostname} hit a problem`, err.message));
    socket.respond({ answers: [{ name: hostname, type: "A", ttl: 120, data: ip }] });
    logEvent("info", "network", `Announcing ${hostname} as ${ip}`, "works only if the container uses host networking");
    return () => socket.destroy();
  } catch (e) {
    logEvent("warn", "network", `Could not announce ${hostname}`, e instanceof Error ? e.message : String(e));
    return null;
  }
}
