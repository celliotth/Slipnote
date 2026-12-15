/**
 * The WebRTC side of the Nest door view, shared by the TV's door window and the doorbell check.
 * Google wants one offer with every address already in it (no trickle), audio then video then a
 * data channel, and answers from an "ICE lite" server that only replies to our checks.
 */

const STUN = "stun:stun.l.google.com:19302";

export function openDoorConnection(): RTCPeerConnection {
  // Google's public STUN server, so the browser also offers its outside address. Without it, a browser
  // that hides its local address (Chrome does, unless the page uses the camera) may never connect.
  const conn = new RTCPeerConnection({ iceServers: [{ urls: STUN }] });
  // Google wants audio, then video, then a data channel, in that order.
  conn.addTransceiver("audio", { direction: "recvonly" });
  conn.addTransceiver("video", { direction: "recvonly" });
  conn.createDataChannel("dataSendChannel");
  return conn;
}

/** Make the offer and wait (up to 4 seconds) until the browser has found its addresses. */
export async function makeDoorOffer(conn: RTCPeerConnection): Promise<string> {
  const offer = await conn.createOffer();
  await conn.setLocalDescription(offer);
  await new Promise<void>((done) => {
    if (conn.iceGatheringState === "complete") return done();
    const t = setTimeout(done, 4000);
    conn.addEventListener("icegatheringstatechange", () => {
      if (conn.iceGatheringState === "complete") {
        clearTimeout(t);
        done();
      }
    });
  });
  return conn.localDescription?.sdp ?? offer.sdp ?? "";
}

/** The a=mid of the first media section, which carries the shared (bundled) connection. */
function firstMid(sdp: string): string | null {
  const m = /^a=mid:(\S+)/m.exec(sdp);
  return m ? m[1] : null;
}

/**
 * Google's answer lists UDP, TCP and "ssltcp" addresses. ssltcp is Chrome's own kind, and Firefox
 * fails the whole connection without pairing anything when it meets Google's TCP and ssltcp
 * addresses. Keep the kinds the browser can use: UDP everywhere, plus plain TCP outside Firefox.
 */
export function usableAnswer(answerSdp: string, firefox: boolean): { sdp: string; dropped: string[] } {
  const dropped: string[] = [];
  const sdp = answerSdp.replace(/^a=candidate:.*(?:\r?\n|$)/gm, (line) => {
    const p = line.trim().split(" ");
    const proto = (p[2] ?? "").toLowerCase();
    if (proto === "udp" || (proto === "tcp" && !firefox)) return line;
    dropped.push(`${proto} ${p[4] ?? "?"}:${p[5] ?? "?"}`);
    return "";
  });
  return { sdp, dropped };
}

export const isFirefox = () => typeof navigator !== "undefined" && /firefox\//i.test(navigator.userAgent);

/**
 * Apply Google's answer (only the addresses this browser can use), then hand the browser each of
 * them again by hand, in case it skipped them in the answer. Adding one twice is harmless.
 * Returns what happened to each address.
 */
export async function applyDoorAnswer(conn: RTCPeerConnection, answerSdp: string): Promise<string[]> {
  const { sdp, dropped } = usableAnswer(answerSdp, isFirefox());
  await conn.setRemoteDescription({ type: "answer", sdp });
  const mid = firstMid(sdp) ?? conn.getTransceivers()[0]?.mid ?? "0";
  const results: string[] = [];
  for (const line of sdp.match(/^a=candidate:.*$/gm) ?? []) {
    const candidate = line.slice(2).trim();
    const p = candidate.split(" ");
    const label = `${(p[2] ?? "?").toLowerCase()} ${p[4] ?? "?"}:${p[5] ?? "?"}`;
    try {
      await conn.addIceCandidate({ candidate, sdpMid: mid, sdpMLineIndex: 0 });
      results.push(`${label} added`);
    } catch (e) {
      results.push(`${label} refused (${e instanceof Error ? e.message : String(e)})`);
    }
  }
  return [...results, ...dropped.map((d) => `${d} left out`)];
}

/** "udp srflx 203.0.113.7:51000" style summaries of the a=candidate lines in an SDP. */
export function sdpCandidates(sdp: string): string[] {
  return (sdp.match(/^a=candidate:.*$/gm) ?? []).map((l) => {
    const p = l.split(" ");
    const host = p[4] ?? "?";
    return `${(p[2] ?? "?").toLowerCase()} ${p[7] ?? "?"} ${host.endsWith(".local") ? "(hidden local address)" : `${host}:${p[5] ?? "?"}`}`;
  });
}

/** The shape of an SDP, for the doorbell check: sections, bundling, ICE lite, and where the addresses sit. */
export function sdpShape(sdp: string): string {
  const parts = sdp.split(/^(?=m=)/m);
  const session = parts[0] ?? "";
  const sections = parts.slice(1).map((s) => {
    const kind = /^m=(\w+) (\d+)/.exec(s);
    const mid = /^a=mid:(\S+)/m.exec(s)?.[1] ?? "?";
    const dir = /^a=(sendrecv|sendonly|recvonly|inactive)/m.exec(s)?.[1] ?? "?";
    const setup = /^a=setup:(\S+)/m.exec(s)?.[1] ?? "?";
    const n = (s.match(/^a=candidate:/gm) ?? []).length;
    return `${kind?.[1] ?? "?"} port ${kind?.[2] ?? "?"} mid ${mid} ${dir} setup ${setup}, ${n} addresses`;
  });
  const sessionCands = (session.match(/^a=candidate:/gm) ?? []).length;
  const bundle = /^a=group:BUNDLE(.*)$/m.exec(sdp)?.[1]?.trim();
  return [
    `bundle: ${bundle ?? "none"}`,
    /^a=ice-lite/m.test(sdp) ? "ICE lite" : "full ICE",
    sessionCands ? `${sessionCands} addresses outside any section` : "",
    /^a=fingerprint:/m.test(sdp) ? "" : "no fingerprint",
    ...sections,
  ]
    .filter(Boolean)
    .join("; ");
}

/** What the browser itself says about the address pairs it has tried, for the doorbell check. */
export async function pairStats(conn: RTCPeerConnection): Promise<{ pairs: string[]; remote: string[]; bytes: number; frames: number }> {
  const stats = await conn.getStats();
  const byId = new Map<string, Record<string, unknown>>();
  stats.forEach((s: Record<string, unknown>) => byId.set(String(s.id), s));
  const where = (id: unknown) => {
    const c = byId.get(String(id));
    if (!c) return "?";
    const addr = String(c.address ?? c.ip ?? "");
    return `${String(c.protocol ?? "?")} ${String(c.candidateType ?? "?")} ${!addr || addr.endsWith(".local") ? "(hidden)" : addr}:${String(c.port ?? "?")}`;
  };
  const pairs: string[] = [];
  const remote: string[] = [];
  let bytes = 0;
  let frames = 0;
  stats.forEach((s: Record<string, unknown>) => {
    if (s.type === "candidate-pair") {
      pairs.push(
        `${where(s.localCandidateId)} → ${where(s.remoteCandidateId)}: ${String(s.state)}${s.nominated ? " (chosen)" : ""}, ${Number(s.requestsSent ?? 0)} sent / ${Number(s.responsesReceived ?? 0)} answered`,
      );
    }
    if (s.type === "remote-candidate") remote.push(where(s.id));
    if (s.type === "inbound-rtp" && s.kind === "video") {
      bytes = Number(s.bytesReceived ?? 0);
      frames = Number(s.framesDecoded ?? 0);
    }
  });
  return { pairs, remote, bytes, frames };
}
