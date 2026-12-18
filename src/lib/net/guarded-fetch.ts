import { lookup } from "node:dns";
import { isIP } from "node:net";
import { Agent, fetch as undiciFetch } from "undici";
import { normalizeIp } from "./ip";

/**
 * fetch that can only connect to addresses the rule allows. The check runs on the address the
 * connection really uses (after the name is looked up), so a name that answers differently the
 * second time can't slip past it. The original name is still used for TLS and the Host header.
 */
export type AddressRule = (ip: string) => boolean;

export class BlockedAddressError extends Error {
  constructor(message = "That address is not allowed") {
    super(message);
    this.name = "BlockedAddressError";
  }
}

const agents = new Map<AddressRule, Agent>();

function agentFor(isBlocked: AddressRule): Agent {
  let agent = agents.get(isBlocked);
  if (agent) return agent;
  agent = new Agent({
    connect: {
      lookup(hostname, options, callback) {
        const host = hostname.replace(/^\[|\]$/g, "");
        if (isIP(host)) {
          if (isBlocked(host)) return callback(new BlockedAddressError(), "", 0);
          return callback(null, host, isIP(host));
        }
        lookup(host, { all: true }, (err, addresses) => {
          if (err) return callback(err, "", 0);
          if (!addresses.length || addresses.some((a) => isBlocked(normalizeIp(a.address)))) {
            return callback(new BlockedAddressError(), "", 0);
          }
          const first = addresses[0]!;
          if ((options as { all?: boolean }).all) {
            (callback as unknown as (e: null, a: typeof addresses) => void)(null, addresses);
            return;
          }
          callback(null, first.address, first.family);
        });
      },
    },
  });
  agents.set(isBlocked, agent);
  return agent;
}

export async function guardedFetch(url: string, init: RequestInit, isBlocked: AddressRule): Promise<Response> {
  // A literal address connects without a name lookup, so the lookup hook never sees it: check it here.
  const host = normalizeIp(new URL(url).hostname);
  if (isIP(host) && isBlocked(host)) throw new BlockedAddressError();
  return (await undiciFetch(url, {
    ...(init as Parameters<typeof undiciFetch>[1]),
    dispatcher: agentFor(isBlocked),
  })) as unknown as Response;
}

/** True when a fetch failed because the guard refused the address (undici wraps the cause). */
export function isBlockedAddressError(e: unknown): boolean {
  for (let cur: unknown = e, i = 0; cur && i < 4; i++, cur = (cur as { cause?: unknown }).cause) {
    if (cur instanceof BlockedAddressError) return true;
  }
  return false;
}
