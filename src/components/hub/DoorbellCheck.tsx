"use client";

import { useEffect, useRef, useState } from "react";
import { applyDoorAnswer, makeDoorOffer, openDoorConnection, pairStats, sdpCandidates, sdpShape } from "@/lib/hub/door-rtc";
import { copyText } from "@/lib/copy-text";

type Line = { ok: boolean | null; text: string };
type Report = { at: string; screen: string; text: string };

const STREAM = "/api/hub/doorbell/stream";

/** Copy text, also on a plain-http address where the browser has no clipboard API. */

async function fetchReports(): Promise<Report[]> {
  const res = await fetch(STREAM, { cache: "no-store", credentials: "include" }).catch(() => null);
  const data = (await res?.json().catch(() => null)) as { reports?: Report[] } | null;
  return data?.reports ?? [];
}

/**
 * Runs the door view step by step in this browser and lists what happened at each step, so a
 * single screenshot shows where it breaks. It opens one Google live view and closes it again. It
 * also shows the last failures the TV screens reported on their own.
 */
export function DoorbellCheck() {
  const [lines, setLines] = useState<Line[]>([]);
  const [answer, setAnswer] = useState("");
  const [running, setRunning] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);
  const [reports, setReports] = useState<Report[]>([]);
  const video = useRef<HTMLVideoElement>(null);
  // Leaving the page ends a check in progress at once (its connection and Google's session).
  const gone = useRef(false);
  const activeConn = useRef<RTCPeerConnection | null>(null);

  useEffect(() => {
    let live = true;
    gone.current = false;
    void fetchReports().then((r) => {
      if (live) setReports(r);
    });
    return () => {
      live = false;
      gone.current = true;
      activeConn.current?.close();
      activeConn.current = null;
    };
  }, []);

  async function run() {
    setRunning(true);
    setCopied(null);
    setAnswer("");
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
      const res = await fetch(STREAM, {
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
      const conn = openDoorConnection();
      pc = conn;
      activeConn.current = conn;
      conn.ontrack = (e) => {
        if (e.track.kind === "video" && video.current) {
          video.current.srcObject = e.streams[0] ?? new MediaStream([e.track]);
          void video.current.play().catch(() => undefined);
        }
      };
      conn.oniceconnectionstatechange = () => add(null, `${at()} Connection check: ${conn.iceConnectionState}`);

      const offerSdp = await makeDoorOffer(conn);
      const mine = sdpCandidates(offerSdp);
      add(
        mine.some((c) => c.includes(" srflx ")) ? true : mine.length ? null : false,
        `${at()} 1. This browser's addresses (${conn.iceGatheringState}): ${mine.length ? mine.join("; ") : "none found"}.`,
      );

      const r = await post({ action: "start", offerSdp });
      if (r.status !== 200 || !r.data.answerSdp) {
        add(false, `${at()} 2. SlipNote asked Google for the door view: HTTP ${r.status}. ${r.data.error ?? "No answer from Google."}`);
        return;
      }
      session = r.data.mediaSessionId ?? "";
      if (gone.current) return; // the page closed while Google answered; finally ends the session
      setAnswer(r.data.answerSdp);
      add(true, `${at()} 2. Google answered: ${sdpShape(r.data.answerSdp)}.`);

      let added: string[];
      try {
        added = await applyDoorAnswer(conn, r.data.answerSdp);
      } catch (e) {
        add(false, `${at()} 3. Browser refused Google's answer: ${e instanceof Error ? e.message : String(e)}`);
        return;
      }
      add(added.some((a) => a.endsWith(" added")), `${at()} 3. Google's addresses given to the browser: ${added.join("; ") || "none"}.`);

      // Up to 20 seconds to connect. The browser's own pair list is read every second, because some
      // browsers empty it once the connection has failed.
      let last = await pairStats(conn);
      const end = Date.now() + 20_000;
      while (!gone.current && Date.now() < end && conn.connectionState !== "connected" && conn.connectionState !== "failed" && conn.connectionState !== "closed") {
        await new Promise((res) => setTimeout(res, 1000));
        const now = await pairStats(conn).catch(() => null);
        if (now && (now.pairs.length || !last.pairs.length)) last = now;
      }
      if (gone.current) return;
      if (conn.connectionState === "connected") {
        await new Promise((res) => setTimeout(res, 3000));
        last = await pairStats(conn);
      } else {
        const now = await pairStats(conn).catch(() => null);
        if (now?.pairs.length) last = now;
      }
      add(last.remote.length > 0, `${at()} 4. Google addresses the browser knows: ${last.remote.join("; ") || "none"}.`);
      add(
        conn.connectionState === "connected",
        `${at()} 5. Connection ${conn.connectionState}. Pairs tried: ${last.pairs.length ? last.pairs.join("; ") : "none"}.`,
      );
      add(last.frames > 0, `${at()} 6. Video received: ${Math.round(last.bytes / 1024)} KB, ${last.frames} frames shown.`);
    } catch (e) {
      add(false, `${at()} Stopped: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      if (session) await post({ action: "stop", mediaSessionId: session }).catch(() => undefined);
      pc?.close();
      if (activeConn.current === pc) activeConn.current = null;
      if (!gone.current) {
        setRunning(false);
        void fetchReports().then(setReports);
      }
    }
  }

  const resultText = () =>
    [
      ...lines.map((l) => `${l.ok === null ? "-" : l.ok ? "OK" : "FAIL"} ${l.text}`),
      ...reports.map((r) => `\nFrom ${r.screen} at ${new Date(r.at).toLocaleString()}:\n${r.text}`),
      answer ? `\nGoogle's answer:\n${answer}` : "",
    ].join("\n");

  const copy = async () => setCopied((await copyText(resultText())) ? "Copied." : "Couldn't copy here. Take a screenshot instead.");

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className="rounded-lg bg-amber-500 px-4 py-2 text-sm font-medium text-stone-950 disabled:opacity-50" disabled={running} onClick={() => void run()}>
          {running ? "Checking…" : "Run the doorbell check"}
        </button>
        {(lines.length || reports.length) && !running ? (
          <button type="button" className="rounded-lg border border-[var(--line)] px-3 py-2 text-sm hover:bg-white/5" onClick={() => void copy()}>
            Copy the results
          </button>
        ) : null}
        {copied ? <span className="text-sm text-[var(--muted)]">{copied}</span> : null}
      </div>
      {lines.length ? (
        <ol className="space-y-1 break-words rounded-lg border border-[var(--line)] p-3 font-mono text-xs">
          {lines.map((l, i) => (
            <li key={i} className={l.ok === false ? "text-rose-300" : l.ok ? "text-emerald-300" : "text-[var(--muted)]"}>
              {l.ok === null ? "·" : l.ok ? "✓" : "✗"} {l.text}
            </li>
          ))}
        </ol>
      ) : null}
      <video ref={video} muted autoPlay playsInline className={`w-60 rounded-lg bg-black ${running ? "" : "hidden"}`} />
      {reports.length ? (
        <div className="space-y-2">
          <p className="text-sm font-medium">What the TV screens reported</p>
          {reports.map((r) => (
            <div key={r.at + r.screen} className="rounded-lg border border-[var(--line)] p-3 text-xs">
              <p className="mb-1 text-[var(--muted)]">
                {r.screen}, {new Date(r.at).toLocaleString()}
              </p>
              <pre className="whitespace-pre-wrap break-words font-mono">{r.text}</pre>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}
