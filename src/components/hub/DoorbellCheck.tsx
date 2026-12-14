"use client";

import { useRef, useState } from "react";

type Line = { ok: boolean | null; text: string };

const STUN = "stun:stun.l.google.com:19302";

/** "udp srflx 203.0.113.7:51000" style summaries of the a=candidate lines in an SDP. */
function candidates(sdp: string): string[] {
  return (sdp.match(/^a=candidate:.*$/gm) ?? []).map((l) => {
    const p = l.split(" ");
    const host = p[4] ?? "?";
    return `${(p[2] ?? "?").toLowerCase()} ${p[7] ?? "?"} ${host.endsWith(".local") ? "(hidden local address)" : `${host}:${p[5] ?? "?"}`}`;
  });
}

function mediaLines(sdp: string): string {
  return (sdp.match(/^m=\w+/gm) ?? []).map((m) => m.slice(2)).join(", ") || "none";
}

/**
 * Runs the door view step by step in this browser and lists what happened at each step, so a
 * single screenshot shows where it breaks. It opens one Google live view and closes it again.
 */
export function DoorbellCheck() {
  const [lines, setLines] = useState<Line[]>([]);
  const [running, setRunning] = useState(false);
  const video = useRef<HTMLVideoElement>(null);

  async function run() {
    setRunning(true);
    const out: Line[] = [];
    const add = (ok: boolean | null, text: string) => {
      out.push({ ok, text });
      setLines([...out]);
    };
    const t0 = performance.now();
    const at = () => `${((performance.now() - t0) / 1000).toFixed(1)}s`;
    let pc: RTCPeerConnection | null = null;
    let session = "";
    const post = async (body: object) => {
      const res = await fetch("/api/hub/doorbell/stream", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        cache: "no-store",
        credentials: "include",
      });
      return { status: res.status, data: (await res.json().catch(() => ({}))) as Record<string, string> };
    };
    try {
      add(null, `Browser: ${navigator.userAgent.replace(/\s*\(KHTML, like Gecko\)/, "")}`);
      if (typeof RTCPeerConnection === "undefined") {
        add(false, "This browser has no WebRTC, so it can't show the door.");
        return;
      }
      pc = new RTCPeerConnection({ iceServers: [{ urls: STUN }] });
      const conn = pc;
      conn.addTransceiver("audio", { direction: "recvonly" });
      conn.addTransceiver("video", { direction: "recvonly" });
      conn.createDataChannel("dataSendChannel");
      conn.ontrack = (e) => {
        add(true, `${at()} Video arrived from Google (${e.track.kind}).`);
        if (e.track.kind === "video" && video.current) {
          video.current.srcObject = e.streams[0] ?? new MediaStream([e.track]);
          void video.current.play().catch(() => undefined);
        }
      };
      conn.oniceconnectionstatechange = () => add(null, `${at()} Connection check: ${conn.iceConnectionState}`);
      conn.onconnectionstatechange = () =>
        add(conn.connectionState === "connected" ? true : conn.connectionState === "failed" ? false : null, `${at()} Connection: ${conn.connectionState}`);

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
      const offerSdp = conn.localDescription?.sdp ?? offer.sdp ?? "";
      const mine = candidates(offerSdp);
      add(
        mine.some((c) => c.includes(" srflx ")) ? true : mine.length ? null : false,
        `${at()} 1. This browser's addresses (${conn.iceGatheringState}): ${mine.length ? mine.join("; ") : "none found"}. Media: ${mediaLines(offerSdp)}.`,
      );

      const r = await post({ action: "start", offerSdp });
      if (r.status !== 200 || !r.data.answerSdp) {
        add(false, `${at()} 2. SlipNote asked Google for the door view: HTTP ${r.status}. ${r.data.error ?? "No answer from Google."}`);
        return;
      }
      session = r.data.mediaSessionId ?? "";
      add(true, `${at()} 2. Google answered. View lasts until ${r.data.expiresAt ? new Date(r.data.expiresAt).toLocaleTimeString() : "?"}.`);
      const theirs = candidates(r.data.answerSdp);
      add(theirs.length > 0, `${at()} 3. Google's addresses: ${theirs.length ? theirs.join("; ") : "none"}. Media: ${mediaLines(r.data.answerSdp)}.`);

      try {
        await conn.setRemoteDescription({ type: "answer", sdp: r.data.answerSdp });
        add(true, `${at()} 4. Browser accepted Google's answer.`);
      } catch (e) {
        add(false, `${at()} 4. Browser refused Google's answer: ${e instanceof Error ? e.message : String(e)}`);
        return;
      }

      // Up to 20 seconds to connect.
      const end = Date.now() + 20_000;
      while (Date.now() < end && conn.connectionState !== "connected" && conn.connectionState !== "failed") {
        await new Promise((res) => setTimeout(res, 500));
      }
      if (conn.connectionState === "connected") await new Promise((res) => setTimeout(res, 3000));

      const stats = await conn.getStats();
      const pairs: string[] = [];
      let bytes = 0;
      let frames = 0;
      stats.forEach((s) => {
        if (s.type === "candidate-pair") pairs.push(`${s.state}${s.nominated ? " (chosen)" : ""}, ${s.requestsSent ?? 0} sent / ${s.responsesReceived ?? 0} answered`);
        if (s.type === "inbound-rtp" && s.kind === "video") {
          bytes = s.bytesReceived ?? 0;
          frames = s.framesDecoded ?? 0;
        }
      });
      add(
        conn.connectionState === "connected",
        `${at()} 5. Connection ${conn.connectionState}. Address pairs tried: ${pairs.length ? pairs.join("; ") : "none"}.`,
      );
      add(frames > 0, `${at()} 6. Video received: ${Math.round(bytes / 1024)} KB, ${frames} frames shown.`);
    } catch (e) {
      add(false, `${at()} Stopped: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      if (session) await post({ action: "stop", mediaSessionId: session }).catch(() => undefined);
      pc?.close();
      setRunning(false);
    }
  }

  const copy = () => void navigator.clipboard?.writeText(lines.map((l) => `${l.ok === null ? "-" : l.ok ? "OK" : "FAIL"} ${l.text}`).join("\n"));

  return (
    <div className="space-y-3">
      <div className="flex gap-2">
        <button type="button" className="rounded-lg bg-amber-500 px-4 py-2 text-sm font-medium text-stone-950 disabled:opacity-50" disabled={running} onClick={() => void run()}>
          {running ? "Checking…" : "Run the doorbell check"}
        </button>
        {lines.length && !running ? (
          <button type="button" className="rounded-lg border border-[var(--line)] px-3 py-2 text-sm" onClick={copy}>
            Copy the results
          </button>
        ) : null}
      </div>
      {lines.length ? (
        <ol className="space-y-1 rounded-lg border border-[var(--line)] p-3 font-mono text-xs">
          {lines.map((l, i) => (
            <li key={i} className={l.ok === false ? "text-rose-300" : l.ok ? "text-emerald-300" : "text-[var(--muted)]"}>
              {l.ok === null ? "·" : l.ok ? "✓" : "✗"} {l.text}
            </li>
          ))}
        </ol>
      ) : null}
      <video ref={video} muted autoPlay playsInline className={`w-60 rounded-lg bg-black ${running ? "" : "hidden"}`} />
    </div>
  );
}
