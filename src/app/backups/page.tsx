"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { clientApi, setCsrfToken } from "@/lib/client-api";

type Data = Awaited<ReturnType<typeof clientApi.backups>>;

const KIND_LABEL = { scheduled: "Automatic", manual: "Back up now", "before-restore": "Safety copy before a restore" } as const;

export default function BackupsPage() {
  const [data, setData] = useState<Data | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);

  const load = useCallback(async () => {
    const me = await clientApi.me();
    if (me.csrfToken) setCsrfToken(me.csrfToken);
    if (me.user.role !== "ADMIN") {
      window.location.href = "/more";
      return;
    }
    setData(await clientApi.backups());
  }, []);

  useEffect(() => {
    load().catch(() => {
      window.location.href = "/login";
    });
  }, [load]);

  const btn =
    "rounded-lg border border-[var(--line)] px-3 py-1.5 text-sm outline-none hover:bg-[var(--surface)] focus-visible:ring-2 focus-visible:ring-[var(--accent)] disabled:opacity-40";

  async function backUp() {
    setBusy(true);
    try {
      await clientApi.backUpNow();
      setMsg({ ok: true, text: "Backup saved." });
      await load();
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : String(e) });
    } finally {
      setBusy(false);
    }
  }

  async function restore(name: string) {
    setBusy(true);
    try {
      const res = await clientApi.restoreBackup(name);
      setConfirming(null);
      setMsg({ ok: true, text: `Restore is ready. Restart the Slipnote container to finish. A safety copy of today's data was saved as ${res.safetyBackup}.` });
      await load();
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : String(e) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto min-h-dvh max-w-md px-5 pb-10 pt-10 md:max-w-2xl md:px-10 md:pt-14">
      <h1 className="text-[26px] font-semibold tracking-tight">Backups</h1>
      <p className="mt-1 text-sm text-[var(--muted)]">
        Slipnote saves a copy of everything (notes, lists, people, chores) every {data?.everyHours ?? 6} hours and keeps the last {data?.keep ?? 20}.
      </p>
      {msg ? <p className={`mt-3 text-sm ${msg.ok ? "text-emerald-400" : "text-[var(--ember)]"}`}>{msg.text}</p> : null}

      {data && !data.supported ? (
        <p className="mt-6 rounded-xl border border-[var(--line)] p-4 text-sm">
          Built-in backups are for the single-container install. This install uses Postgres, so back up its database with your usual tools.
        </p>
      ) : null}

      {data?.supported ? (
        <>
          {data.restorePending ? (
            <p className="mt-4 rounded-xl border border-[var(--ember)] p-4 text-sm">
              A restore is waiting. <strong>Restart the Slipnote container</strong> (Unraid, Docker tab, Restart) to finish it.
            </p>
          ) : null}

          <section className="mt-6 rounded-2xl border border-[var(--line)] p-4" aria-label="Where backups go">
            <h2 className="text-[15px] font-medium">Where they are kept</h2>
            <p className="mt-1 text-sm text-[var(--muted)]">
              In the <code>{data.folder}</code> folder, which on Unraid is inside the Slipnote appdata share. Point your usual backup tool at that folder (for
              example Duplicati or rclone) to copy it to Google Drive or another computer.
            </p>
            <p className={`mt-2 text-sm ${data.encrypted ? "text-emerald-400" : "text-[var(--ember)]"}`}>
              {data.encrypted
                ? "Backups are encrypted with your passphrase. Keep a copy of the passphrase: without it they cannot be restored."
                : "Backups are not encrypted. They contain sign-in details, so set a Backup passphrase in the container settings before copying them anywhere."}
            </p>
            <button type="button" className={`${btn} mt-3`} disabled={busy} onClick={() => backUp()}>
              {busy ? "Working…" : "Back up now"}
            </button>
          </section>

          <section className="mt-6" aria-label="Saved backups">
            <h2 className="text-[15px] font-medium">Saved backups</h2>
            {data.backups.length === 0 ? <p className="mt-1 text-sm text-[var(--muted)]">None yet. The first one is made within a few minutes.</p> : null}
            <ul className="mt-2 divide-y divide-[var(--line)] border-y border-[var(--line)]">
              {data.backups.map((b) => (
                <li key={b.name} className="py-3">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <span className="text-[15px]">{new Date(b.createdAt).toLocaleString()}</span>
                    <span className="text-xs text-[var(--muted)]">
                      {KIND_LABEL[b.kind]} · {Math.max(1, Math.round(b.bytes / 1024))} KB{b.encrypted ? " · encrypted" : ""}
                    </span>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-2">
                    <a className={btn} href={`/api/backups/${encodeURIComponent(b.name)}/download`}>
                      Download
                    </a>
                    {confirming === b.name ? (
                      <>
                        <button type="button" className={`${btn} border-[var(--ember)] text-[var(--ember)]`} disabled={busy} onClick={() => restore(b.name)}>
                          Yes, restore this one
                        </button>
                        <button type="button" className={btn} onClick={() => setConfirming(null)}>
                          Cancel
                        </button>
                      </>
                    ) : (
                      <button type="button" className={btn} onClick={() => setConfirming(b.name)}>
                        Restore
                      </button>
                    )}
                  </div>
                  {confirming === b.name ? (
                    <p className="mt-2 text-xs text-[var(--muted)]">
                      Everything is put back as it was at that time; anything added since is lost. We save a safety copy of today first, and you finish by
                      restarting the container.
                    </p>
                  ) : null}
                </li>
              ))}
            </ul>
          </section>
        </>
      ) : null}

      <Link href="/more" className="mt-8 block text-sm text-[var(--muted)] underline">
        Back to More
      </Link>
    </div>
  );
}
