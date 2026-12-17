"use client";

import { useEffect, useState } from "react";
import { clientApi } from "@/lib/client-api";

/**
 * "Add a Google calendar" on the TV hub Calendars card.
 * With Google sign-in set up on the server it is the usual Connect button. Without it (the normal home setup),
 * it opens a short how-to for the calendar's private iCal link and saves it here, so nobody lands on a JSON error.
 */
export function AddGoogleCalendar({
  googleSignIn,
  onAdded,
}: {
  googleSignIn: boolean;
  onAdded: (label: string) => void | Promise<void>;
}) {
  // The old Connect link sends people here (/tv-hub#add-google) when Google sign-in isn't set up. The TV hub page
  // only renders this after its data loads in the browser, so reading the hash on first render is safe.
  const [open, setOpen] = useState(() => typeof window !== "undefined" && window.location.hash === "#add-google");
  const [label, setLabel] = useState("");
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [added, setAdded] = useState<string | null>(null);

  useEffect(() => {
    if (window.location.hash !== "#add-google") return;
    const el = document.getElementById("add-google");
    // Unfold the Calendars card if it was left folded (its toggle handler keeps its own state in step).
    const card = el?.closest("details");
    if (card && !card.open) card.open = true;
    requestAnimationFrame(() => el?.scrollIntoView({ block: "center" }));
  }, []);

  if (googleSignIn) {
    return (
      <a href="/api/calendar/google/connect" className="rounded-lg bg-amber-500 px-3 py-1.5 font-medium text-stone-950">
        Connect a Google account
      </a>
    );
  }

  async function add() {
    setErr(null);
    setAdded(null);
    const link = url.trim();
    if (!link) {
      setErr("Paste the calendar's secret address first.");
      return;
    }
    if (/calendar\.google\.com\/calendar\/(u\/\d+\/)?(r|embed)\b/.test(link)) {
      setErr("That is the calendar's web page. Copy the \"Secret address in iCal format\" instead (it ends in .ics).");
      return;
    }
    const name = label.trim() || "Google calendar";
    setBusy(true);
    try {
      await clientApi.addIcsCalendar({ label: name.slice(0, 80), url: link, visibility: "SHARED" });
      setUrl("");
      setLabel("");
      setAdded(`${name} added. Paste another, or close this.`);
      await onAdded(name);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Could not add it");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div id="add-google" className={open ? "basis-full rounded-xl border border-[var(--line)] p-3" : ""}>
      {!open ? (
        <button
          type="button"
          className="rounded-lg bg-amber-500 px-3 py-1.5 font-medium text-stone-950"
          onClick={() => setOpen(true)}
        >
          Add a Google calendar
        </button>
      ) : (
        <div className="space-y-2 text-sm">
          <div className="flex items-center justify-between gap-2">
            <p className="font-medium">Add a Google calendar</p>
            <button type="button" className="text-xs text-[var(--muted)]" onClick={() => setOpen(false)}>
              Close
            </button>
          </div>
          <ol className="list-decimal space-y-0.5 pl-5 text-xs text-[var(--muted)]">
            <li>
              On a computer, open{" "}
              <a
                href="https://calendar.google.com/calendar/r/settings"
                target="_blank"
                rel="noreferrer"
                className="text-amber-400 underline"
              >
                Google Calendar settings
              </a>{" "}
              (signed in to the account that has the calendar).
            </li>
            <li>On the left, under &ldquo;Settings for my calendars&rdquo;, click the calendar.</li>
            <li>Click &ldquo;Integrate calendar&rdquo; and copy &ldquo;Secret address in iCal format&rdquo;.</li>
            <li>Paste it below. Repeat for each calendar and each Google account.</li>
          </ol>
          <input
            className="w-full rounded-lg border border-[var(--line)] bg-[var(--background)] px-3 py-2"
            placeholder="Name on the TV, e.g. Mom's work"
            value={label}
            maxLength={80}
            onChange={(e) => setLabel(e.target.value)}
          />
          <input
            className="w-full rounded-lg border border-[var(--line)] bg-[var(--background)] px-3 py-2"
            placeholder="https://calendar.google.com/calendar/ical/…/basic.ics"
            value={url}
            inputMode="url"
            onChange={(e) => setUrl(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") void add();
            }}
          />
          {err ? <p className="text-xs text-red-400">{err}</p> : null}
          {added ? <p className="text-xs text-emerald-400" role="status">{added}</p> : null}
          <button
            type="button"
            disabled={busy}
            className="rounded-lg bg-amber-500 px-3 py-1.5 font-medium text-stone-950 disabled:opacity-60"
            onClick={() => void add()}
          >
            {busy ? "Checking the link…" : "Add calendar"}
          </button>
          <p className="text-xs text-[var(--muted)]">
            Keep the secret address private: anyone with it can see that calendar. A calendar someone else shares with you
            may not show a secret address; its owner can copy it from their own account.
          </p>
        </div>
      )}
    </div>
  );
}
