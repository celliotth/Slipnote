import net from "node:net";

export interface NetDiagnosis {
  ok: boolean;
  /** Milliseconds to connect (when ok) or to fail. */
  ms: number;
  /** Node error code such as ECONNREFUSED, when known. */
  code?: string;
  /** What happened, in plain words. */
  message: string;
  /** What to try next. */
  hint?: string;
}

/** Turn a low-level socket error into a plain-English reason and a next step. */
export function describeNetError(
  err: unknown,
  host: string,
  port: number,
): { code: string; message: string; hint: string } {
  const code =
    typeof err === "object" && err && "code" in err ? String((err as { code: unknown }).code) : "";
  const text = err instanceof Error ? err.message : String(err);
  const where = `${host}:${port}`;

  if (code === "ECONNREFUSED") {
    return {
      code,
      message: `The printer at ${where} refused the connection.`,
      hint: `The printer is on the network, but port ${port} is closed. Turn on raw / "port 9100" printing in the printer's network settings, or check the port number.`,
    };
  }
  if (code === "ETIMEDOUT" || /timeout|timed out/i.test(text)) {
    return {
      code: code || "ETIMEDOUT",
      message: `No answer from ${where}.`,
      hint: "Check the IP address, that the printer is on, and that the Slipnote server can reach that network. A printer on another VLAN or Wi-Fi guest network is often blocked.",
    };
  }
  if (code === "EHOSTUNREACH" || code === "ENETUNREACH") {
    return {
      code,
      message: `There is no route from the server to ${where}.`,
      hint: "The server cannot reach that address. Check the IP, and whether the printer is on the same network (or a routed one) as the server.",
    };
  }
  if (code === "ENOTFOUND" || code === "EAI_AGAIN") {
    return {
      code,
      message: `The name "${host}" could not be found.`,
      hint: "Use the printer's IP address (for example 192.168.1.50) instead of a name.",
    };
  }
  if (code === "ECONNRESET" || code === "EPIPE") {
    return {
      code,
      message: `The printer at ${where} dropped the connection.`,
      hint: "Many receipt printers accept only one connection at a time. Close any other app or driver using the printer, wait a few seconds and try again.",
    };
  }
  return {
    code: code || "ERROR",
    message: `Could not talk to the printer at ${where}: ${text}`,
    hint: "Check the IP address and port, and that the printer is on.",
  };
}

/** Try one TCP connection and report exactly what happened. */
export function diagnoseTcp(host: string, port: number, timeoutMs = 4000): Promise<NetDiagnosis> {
  const started = Date.now();
  return new Promise((resolve) => {
    let settled = false;
    const done = (r: NetDiagnosis) => {
      if (settled) return;
      settled = true;
      resolve(r);
    };
    const socket = net.createConnection({ host, port }, () => {
      const ms = Date.now() - started;
      socket.end();
      done({ ok: true, ms, message: `Connected to ${host}:${port} in ${ms} ms.` });
    });
    socket.setTimeout(timeoutMs);
    socket.on("timeout", () => {
      socket.destroy();
      const d = describeNetError(new Error("timeout"), host, port);
      done({ ok: false, ms: Date.now() - started, ...d });
    });
    socket.on("error", (err) => {
      socket.destroy();
      const d = describeNetError(err, host, port);
      done({ ok: false, ms: Date.now() - started, ...d });
    });
  });
}
