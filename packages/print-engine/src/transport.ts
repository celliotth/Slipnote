import net from "node:net";
import fs from "node:fs/promises";
import path from "node:path";

/** Sends raw bytes to a printer — portable across Docker, desktop, and Pi. */
export interface PrintTransport {
  readonly kind: string;
  send(data: Buffer): Promise<void>;
  probe?(): Promise<boolean>;
}

export interface TcpPrinterConfig {
  host: string;
  port: number;
  timeoutMs?: number;
}

export function createTcpTransport(config: TcpPrinterConfig): PrintTransport {
  const timeoutMs = config.timeoutMs ?? 8000;
  return {
    kind: "tcp",
    async send(data: Buffer) {
      await new Promise<void>((resolve, reject) => {
        const socket = net.createConnection(
          { host: config.host, port: config.port },
          () => {
            socket.write(data, (err) => {
              if (err) reject(err);
              else socket.end(resolve);
            });
          },
        );
        socket.setTimeout(timeoutMs);
        socket.on("timeout", () => {
          socket.destroy();
          reject(new Error("Printer TCP timeout"));
        });
        socket.on("error", reject);
      });
    },
    async probe() {
      try {
        await new Promise<void>((resolve, reject) => {
          const socket = net.createConnection(
            { host: config.host, port: config.port },
            () => {
              socket.end();
              resolve();
            },
          );
          socket.setTimeout(2000);
          socket.on("timeout", () => {
            socket.destroy();
            reject(new Error("offline"));
          });
          socket.on("error", reject);
        });
        return true;
      } catch {
        return false;
      }
    },
  };
}

export function createFileTransport(filePath: string): PrintTransport {
  return {
    kind: "file",
    async send(data: Buffer) {
      await fs.mkdir(path.dirname(filePath), { recursive: true });
      await fs.appendFile(filePath, data);
    },
  };
}

/** Fake TCP listener for local dev — connect with host 127.0.0.1:9100 */
export function createLoopbackCaptureTransport(
  host = "127.0.0.1",
  port = 19100,
): PrintTransport & { getLastPayload(): Buffer | null; listen(): Promise<void> } {
  let last: Buffer | null = null;
  let server: net.Server | null = null;
  return {
    kind: "loopback",
    getLastPayload: () => last,
    async listen() {
      if (server) return;
      server = net.createServer((socket) => {
        const chunks: Buffer[] = [];
        socket.on("data", (c) => chunks.push(c));
        socket.on("end", () => {
          last = Buffer.concat(chunks);
        });
      });
      await new Promise<void>((resolve) => server!.listen(port, host, resolve));
    },
    async send(data: Buffer) {
      last = data;
      return createTcpTransport({ host, port }).send(data);
    },
  };
}

/**
 * Future: remote print agent at another site dials out to hosted Slipnote.
 * Not implemented in v1 — interface only.
 */
export interface RemotePrintAgentTransport extends PrintTransport {
  readonly kind: "remote-agent";
  agentId: string;
  connect(): Promise<void>;
  disconnect(): Promise<void>;
}

export type PrintTransportFactory = (options: {
  mode: "tcp" | "file" | "remote-agent";
  host?: string;
  port?: number;
  filePath?: string;
}) => PrintTransport;