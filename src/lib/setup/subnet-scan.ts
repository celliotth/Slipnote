import net from "node:net";

export async function probeHostPort(host: string, port = 9100, timeoutMs = 400): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = net.createConnection({ host, port }, () => {
      socket.destroy();
      resolve(true);
    });
    socket.setTimeout(timeoutMs);
    socket.on("timeout", () => {
      socket.destroy();
      resolve(false);
    });
    socket.on("error", () => resolve(false));
  });
}

/** Scan up to maxHosts addresses in a /24 style block (last octet 1..maxHosts). */
export async function scanSubnet9100(prefix: string, maxHosts = 32): Promise<string[]> {
  const base = prefix.replace(/\.\d+$/, "");
  const found: string[] = [];
  for (let i = 1; i <= maxHosts; i++) {
    const host = `${base}.${i}`;
    if (await probeHostPort(host)) found.push(host);
  }
  return found;
}