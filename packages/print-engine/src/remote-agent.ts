import type { PrintTransport } from "./transport";

/**
 * Planned v2: a lightweight agent at a remote site connects outbound to a hosted
 * Slipnote instance and pulls print jobs (no inbound port on the home LAN).
 */
export interface RemotePrintAgentClient {
  agentId: string;
  connect(): Promise<void>;
  disconnect(): Promise<void>;
  createTransport(): RemotePrintAgentTransport;
}

export interface RemotePrintAgentTransport extends PrintTransport {
  readonly kind: "remote-agent";
}