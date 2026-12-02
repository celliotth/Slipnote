"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { VoiceSetupForm } from "@/components/VoiceSetupForm";
import { clientApi, setCsrfToken, type DiagnosticsWire, type VoiceCheckWire } from "@/lib/client-api";

type CheckResult = { ok: boolean; ms: number; message: string; hint?: string };

const STATUS_LABEL: Record<string, string> = {
  QUEUED: "Waiting to print",
  PRINTING: "Printing",
  DONE: "Printed",
  FAILED: "Failed",
  HELD: "On hold",
  CANCELLED: "Cancelled",
};

function ago(iso: string): string {
  const s = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 1000));
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return `${Math.round(s / 86400)} d ago`;
}

export default function DiagnosticsPage() {
  const [data, setData] = useState<DiagnosticsWire | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [auto, setAuto] = useState(true);
  const [onlyProblems, setOnlyProblems] = useState(false);
  const [checks, setChecks] = useState<Record<string, CheckResult | "busy">>({});
  const [copied, setCopied] = useState(false);
  const [build, setBuild] = useState<string | null>(null);
  const [restartNote, setRestartNote] = useState<string | null>(null);
  const [voice, setVoice] = useState<{ speech: VoiceCheckWire; ai: VoiceCheckWire } | null>(null);
  const [voiceBusy, setVoiceBusy] = useState(false);
  const [secure, setSecure] = useState<boolean | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  useEffect(() => {
    clientApi.me().then((m) => setIsAdmin(m.user.role === "ADMIN")).catch(() => undefined);
  }, []);
  useEffect(() => setSecure(window.isSecureContext), []);

  async function testVoice() {
    setVoiceBusy(true);
    try {
      setVoice(await clientApi.voiceCheck());
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not run the test");
    } finally {
      setVoiceBusy(false);
    }
  }

  const load = useCallback(async () => {
    const me = await clientApi.me();
    if (me.csrfToken) setCsrfToken(me.csrfToken);
    if (me.user.role === "CHILD") {
      setError("Troubleshooting is for parents. Ask a parent if something isn't printing.");
      return;
    }
    setData(await clientApi.diagnostics());
    clientApi.version().then((v) => setBuild(v.build)).catch(() => undefined);
    setError(null);
  }, []);

  useEffect(() => {
    const id = window.location.hash.slice(1);
    if (id) setTimeout(() => document.getElementById(id)?.scrollIntoView({ behavior: "smooth" }), 400);
  }, []);

  useEffect(() => {
    load().catch((e) => setError(e instanceof Error ? e.message : "Could not load"));
  }, [load]);

  useEffect(() => {
    if (!auto) return;
    const t = setInterval(() => load().catch(() => undefined), 4000);
    return () => clearInterval(t);
  }, [auto, load]);

  async function check(id: string) {
    setChecks((c) => ({ ...c, [id]: "busy" }));
    try {
      const r = await clientApi.checkPrinterConnection(id);
      setChecks((c) => ({ ...c, [id]: r }));
    } catch (e) {
      setChecks((c) => ({ ...c, [id]: { ok: false, ms: 0, message: e instanceof Error ? e.message : "Check failed" } }));
    }
    load().catch(() => undefined);
  }

  const lines = useMemo(
    () => (data?.log ?? []).filter((l) => !onlyProblems || l.level !== "info"),
    [data, onlyProblems],
  );

  async function restartHeld() {
    try {
      const r = await clientApi.restartHeldPrintJobs();
      setError(null);
      setRestartNote(r.restarted > 0 ? `${r.restarted} slip${r.restarted === 1 ? "" : "s"} restarted.` : "Nothing was on hold.");
      load().catch(() => undefined);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not restart");
    }
  }

  async function copyLog() {
    const text = [...lines]
      .reverse()
      .map((l) => `${l.t} ${l.level.toUpperCase()} [${l.source}] ${l.message}${l.detail ? ` (${l.detail})` : ""}`)
      .join("\n");
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setError("Copy is blocked in this browser. Use Download instead.");
    }
  }

  const btn =
    "rounded-lg border border-[var(--line)] px-3 py-1.5 text-sm outline-none hover:bg-[var(--surface)] focus-visible:ring-2 focus-visible:ring-[var(--accent)]";

  const heldCount = data?.jobs.filter((j) => j.status === "HELD").length ?? 0;
  const worker = data?.worker;
  const workerText =
    worker?.state === "running"
      ? `Running — active ${worker.lastSeenSecondsAgo}s ago`
      : worker?.state === "stopped"
        ? `Not responding — last active ${worker.lastSeenSecondsAgo}s ago`
        : "No sign of it yet";
  const workerColor =
    worker?.state === "running" ? "bg-emerald-400" : worker?.state === "stopped" ? "bg-[var(--ember)]" : "bg-[var(--muted)]";

  return (
    <div className="mx-auto min-h-dvh max-w-md px-5 pb-10 pt-10 md:max-w-3xl md:px-10 md:pt-14">
      <h1 className="text-[26px] font-semibold tracking-tight">Troubleshooting</h1>
      <p className="mt-1 text-sm text-[var(--muted)]">
        Why isn&apos;t it printing? Start at the top.{build ? ` · Build ${build}` : ""}
      </p>
      {error ? <p className="mt-4 text-sm text-[var(--ember)]">{error}</p> : null}

      <section className="mt-8" aria-label="Print worker">
        <h2 className="text-[15px] font-medium">1. Is printing switched on?</h2>
        <div className="mt-2 flex items-start gap-3 border-y border-[var(--line)] py-3">
          <span className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${workerColor}`} aria-hidden />
          <div className="text-[15px]">
            <p>Print worker: {workerText}</p>
            {worker?.state !== "running" ? (
              <p className="mt-1 text-sm text-[var(--muted)]">
                The worker is what sends slips to the printer. In Unraid, open the container&apos;s log (Docker tab →
                Slipnote → Logs). Restarting the container usually brings it back.
              </p>
            ) : null}
            {data && data.printMode !== "disabled" ? (
              <p className="mt-1 text-sm text-[var(--ember)]">
                Test mode is on ({data.printMode}): slips are NOT sent to your printer. Remove the
                SLIPNOTE_PRINT_DEV_MODE setting to print for real.
              </p>
            ) : null}
          </div>
        </div>
      </section>

      <section className="mt-8" aria-label="Printers">
        <h2 className="text-[15px] font-medium">2. Can the server reach your printer?</h2>
        {!data || data.printers.length === 0 ? (
          <p className="mt-2 text-sm text-[var(--muted)]">No printers saved yet. Add one in Settings.</p>
        ) : (
          <ul className="mt-2 divide-y divide-[var(--line)] border-y border-[var(--line)]">
            {data.printers.map((p) => {
              const r = checks[p.id];
              return (
                <li key={p.id} className="py-3">
                  <div className="flex items-center justify-between gap-3">
                    <span className="min-w-0">
                      <span className="block truncate text-[15px]">{p.name}</span>
                      <span className="block text-sm text-[var(--muted)]">
                        {p.host}:{p.port}
                      </span>
                      {p.isDefault ? (
                        <span className="mt-0.5 block text-xs text-[var(--accent)]">Used when no printer is chosen</span>
                      ) : null}
                    </span>
                    <button type="button" onClick={() => check(p.id)} disabled={r === "busy"} className={`${btn} shrink-0`}>
                      {r === "busy" ? "Checking…" : "Check connection"}
                    </button>
                  </div>
                  {r && r !== "busy" ? (
                    <div className="mt-2 text-sm">
                      <p className={r.ok ? "text-emerald-400" : "text-[var(--ember)]"}>
                        {r.ok ? "✓ " : "✗ "}
                        {r.message}
                      </p>
                      {r.hint ? <p className="mt-0.5 text-[var(--muted)]">{r.hint}</p> : null}
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
        {data && data.printers.length > 1 ? (
          <p className="mt-2 text-sm text-[var(--muted)]">
            Slips with no printer chosen go to the one marked above. Remove printers you don&apos;t use in Settings.
          </p>
        ) : null}
      </section>

      {heldCount > 0 || restartNote ? (
        <section className="mt-6 rounded-2xl border border-[var(--accent)] bg-[var(--surface)] p-4" aria-label="Held slips">
          {heldCount > 0 ? (
            <>
              <p className="text-[15px] font-medium">
                {heldCount} slip{heldCount === 1 ? " is" : "s are"} on hold
              </p>
              <p className="mt-1 text-sm text-[var(--muted)]">
                They failed three times, so Slipnote stopped trying. Once the connection check above says Connected, restart
                them and they will print.
              </p>
              <button
                type="button"
                onClick={() => restartHeld()}
                className="glow-accent mt-3 rounded-xl bg-[var(--accent)] px-4 py-2 text-[15px] font-semibold text-[var(--background)] outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
              >
                Restart held slips
              </button>
            </>
          ) : null}
          {restartNote ? <p className="mt-2 text-sm text-emerald-400">{restartNote}</p> : null}
        </section>
      ) : null}

      <section className="mt-8" aria-label="Recent print attempts">
        <h2 className="text-[15px] font-medium">3. What happened to the last slips?</h2>
        {!data || data.jobs.length === 0 ? (
          <p className="mt-2 text-sm text-[var(--muted)]">Nothing has been sent to print yet.</p>
        ) : (
          <ul className="mt-2 divide-y divide-[var(--line)] border-y border-[var(--line)]">
            {data.jobs.map((j) => (
              <li key={j.id} className="py-3">
                <div className="flex items-baseline justify-between gap-3">
                  <span className="truncate text-[15px]">{j.label}</span>
                  <span className="shrink-0 text-sm text-[var(--muted)]">{ago(j.createdAt)}</span>
                </div>
                <p className={`text-sm ${j.status === "FAILED" ? "text-[var(--ember)]" : "text-[var(--muted)]"}`}>
                  {STATUS_LABEL[j.status] ?? j.status}
                  {j.attempts > 0 ? ` · ${j.attempts} ${j.attempts === 1 ? "try" : "tries"}` : ""}
                  {j.status === "FAILED" && j.nextAttemptAt ? " · will try again" : ""}
                  {j.printer ? ` · ${j.printer}` : ""}
                </p>
                {j.error ? <p className="mt-0.5 text-sm text-[var(--ember)]">{j.error}</p> : null}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section id="secure" className="mt-8 scroll-mt-6" aria-label="Secure connection">
        <h2 className="text-[15px] font-medium">Secure connection</h2>
        <p className="mt-1 text-sm text-[var(--muted)]">
          Web addresses that start with <strong>https://</strong> are encrypted and show a padlock. Phones only allow the microphone and
          notifications on those pages, so this matters for two features. Everything else works on plain <strong>http://</strong>.
        </p>
        {secure === null ? (
          <p className="mt-2 text-sm text-[var(--muted)]">Checking…</p>
        ) : secure ? (
          <p className="mt-2 text-sm text-emerald-400">✓ This page is secure. The microphone button and phone notifications can work.</p>
        ) : (
          <div className="mt-2 text-sm">
            <p className="text-[var(--ember)]">✗ This page is not secure, so the microphone button and phone notifications are switched off by your browser.</p>
            <p className="mt-2 font-medium">Fix it with Nginx Proxy Manager (a few steps, once):</p>
            <ol className="mt-1 list-decimal space-y-1 pl-5 text-[var(--muted)]">
              <li>Get a certificate for a name you own, like slipnote.yourdomain.com, using the DNS challenge.</li>
              <li>Add a Proxy Host for that name that points to this server on port 43123, with the certificate.</li>
              <li>In Pi-hole, add a Local DNS record so that name points to Nginx Proxy Manager.</li>
              <li>Open Slipnote at the new https:// name on each phone. QR codes follow the address you use.</li>
            </ol>
            <p className="mt-2">
              Full steps with screenshots-level detail:{" "}
              <a className="underline" href="https://github.com/celliotth/Slipnote/blob/main/docs/https.md" target="_blank" rel="noreferrer">
                the secure address guide
              </a>
              .
            </p>
          </div>
        )}
      </section>

      <section id="voice" className="mt-8 scroll-mt-6" aria-label="Voice notes and AI">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-[15px] font-medium">Voice notes and AI</h2>
          <button type="button" className={btn} onClick={() => testVoice()} disabled={voiceBusy}>
            {voiceBusy ? "Testing…" : "Test"}
          </button>
        </div>
        <p className="mt-1 text-sm text-[var(--muted)]">
          Speech to text turns a recording into words. The AI then organizes the words into a note and a to-do list.
        </p>
        {isAdmin ? <VoiceSetupForm onSaved={() => setVoice(null)} /> : null}
        {voice ? (
          <ul className="mt-2 divide-y divide-[var(--line)] border-y border-[var(--line)]">
            {(
              [
                ["Speech to text", voice.speech],
                ["AI that organizes the note", voice.ai],
              ] as const
            ).map(([label, r]) => (
              <li key={label} className="py-3">
                <p className="text-[15px]">{label}</p>
                <p className={`text-sm ${r.ok ? "text-emerald-400" : r.configured ? "text-[var(--ember)]" : "text-[var(--muted)]"}`}>
                  {r.ok ? "✓ " : r.configured ? "✗ " : ""}
                  {r.message}
                </p>
                {r.hint ? <p className="text-sm text-[var(--muted)]">{r.hint}</p> : null}
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-2 text-sm text-[var(--muted)]">Press Test to see whether both are connected.{isAdmin ? "" : " An admin sets these up here."}</p>
        )}
      </section>

      <section className="mt-8" aria-label="Activity log">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-[15px] font-medium">Activity log</h2>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className={btn} onClick={() => setOnlyProblems((v) => !v)} aria-pressed={onlyProblems}>
              {onlyProblems ? "Showing problems" : "Showing everything"}
            </button>
            <button type="button" className={btn} onClick={() => copyLog()}>
              {copied ? "Copied" : "Copy"}
            </button>
            <a className={btn} href="/api/diagnostics/log" download>
              Download
            </a>
          </div>
        </div>
        <label className="mt-3 flex items-center gap-2 text-sm text-[var(--muted)]">
          <input type="checkbox" checked={auto} onChange={(e) => setAuto(e.target.checked)} />
          Refresh every few seconds
        </label>
        <div className="mt-2 max-h-[28rem] overflow-y-auto rounded-xl border border-[var(--line)] bg-[var(--surface)] p-3 font-mono text-[12px] leading-relaxed">
          {lines.length === 0 ? (
            <p className="text-[var(--muted)]">Nothing logged yet. Events appear here as slips print.</p>
          ) : (
            lines.map((l, i) => (
              <p key={`${l.t}-${i}`} className="break-words py-0.5">
                <span className="text-[var(--muted)]">{new Date(l.t).toLocaleTimeString()} </span>
                <span className={l.level === "error" ? "text-[var(--ember)]" : l.level === "warn" ? "text-[var(--accent)]" : ""}>
                  {l.message}
                </span>
                {l.detail ? <span className="text-[var(--muted)]"> ({l.detail})</span> : null}
              </p>
            ))
          )}
        </div>
        <p className="mt-2 text-sm text-[var(--muted)]">
          Send this log (Copy or Download) when asking for help. It never includes passwords.
        </p>
      </section>
    </div>
  );
}
