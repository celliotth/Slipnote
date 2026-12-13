"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ConnectScreen } from "@/components/hub/ConnectScreen";
import { clientApi, setCsrfToken } from "@/lib/client-api";

type Path = "pi" | "browser" | null;

const card = "rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-5";

function Step({
  n,
  title,
  children,
  done,
}: {
  n: number;
  title: string;
  children: React.ReactNode;
  done?: boolean;
}) {
  return (
    <section className={`${card} mt-4`}>
      <h2 className="flex items-center gap-3 text-lg font-semibold">
        <span
          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-base ${
            done
              ? "bg-emerald-500 text-stone-950"
              : "bg-amber-500 text-stone-950"
          }`}
        >
          {done ? "✓" : n}
        </span>
        {title}
      </h2>
      <div className="mt-3 space-y-3 text-[15px] leading-relaxed">
        {children}
      </div>
    </section>
  );
}

function Copyable({ text, label }: { text: string; label: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div>
      <div className="break-all rounded-xl bg-black px-4 py-3 font-mono text-lg text-amber-300">
        {text}
      </div>
      <button
        type="button"
        className="mt-1 text-sm text-amber-400"
        onClick={() =>
          navigator.clipboard
            ?.writeText(text)
            .then(() => setCopied(true))
            .catch(() => undefined)
        }
      >
        {copied ? "Copied ✓" : label}
      </button>
    </div>
  );
}

/** Rows of "Setting: what to choose" for the Raspberry Pi Imager step. */
function Settings({ rows }: { rows: [string, React.ReactNode][] }) {
  return (
    <dl className="divide-y divide-[var(--line)] rounded-xl border border-[var(--line)]">
      {rows.map(([k, v]) => (
        <div
          key={k}
          className="grid grid-cols-[8.5rem_1fr] gap-3 px-3 py-2 text-sm"
        >
          <dt className="text-[var(--muted)]">{k}</dt>
          <dd>{v}</dd>
        </div>
      ))}
    </dl>
  );
}

export default function TvSetupPage() {
  const [isAdmin, setIsAdmin] = useState<boolean | null>(null);
  const [path, setPath] = useState<Path>(null);
  const [origin, setOrigin] = useState("");
  const [tall, setTall] = useState(true);
  const [connected, setConnected] = useState<string | null>(null);

  useEffect(() => {
    const t = setTimeout(() => {
      setOrigin(window.location.origin);
      clientApi
        .me()
        .then((me) => {
          if (me.csrfToken) setCsrfToken(me.csrfToken);
          setIsAdmin(me.user.role === "ADMIN");
        })
        .catch(() => {
          window.location.href = "/login";
        });
    }, 0);
    return () => clearTimeout(t);
  }, []);

  // A Pi or TV can't reach "localhost": that only means "this same device".
  const localOnly = /^https?:\/\/(localhost|127\.|\[::1\])/i.test(origin);
  const piLine = `curl -fsSL ${origin}/pi | sudo bash${tall ? " -s -- --rotate 90" : ""}`;
  const tvAddress = `${origin}/tv`;

  if (isAdmin === null)
    return (
      <div className="mx-auto max-w-md px-5 pt-10 text-[var(--muted)]">
        Loading…
      </div>
    );

  return (
    <div className="mx-auto min-h-dvh max-w-md px-5 pb-28 pt-10 md:max-w-2xl md:px-10 md:pt-14">
      <Link href="/tv-hub" className="text-sm text-amber-400">
        ← TV hub
      </Link>
      <h1 className="mt-2 text-[28px] font-semibold tracking-tight">
        Set up a TV screen
      </h1>
      <p className="mt-1 text-[15px] text-[var(--muted)]">
        Follow these steps one at a time. You only do this once; after that the
        TV looks after itself.
      </p>

      {!isAdmin ? (
        <p className={`${card} mt-6`}>
          Ask the person who set up SlipNote (an admin) to connect the screen.
          They&apos;ll need to type a code.
        </p>
      ) : null}

      {localOnly ? (
        <p className="mt-4 rounded-xl bg-amber-500/15 px-4 py-3 text-sm text-amber-200">
          You opened SlipNote as <b>{origin}</b>, which only works on this
          computer. Open SlipNote using its home network address instead (the
          one you use on your phone), then come back to this page.
        </p>
      ) : null}

      {isAdmin && !localOnly ? (
        <>
          <section className={`${card} mt-6`}>
            <h2 className="text-lg font-semibold">What will show SlipNote?</h2>
            <div className="mt-3 grid gap-3">
              {(
                [
                  [
                    "pi",
                    "A Raspberry Pi behind the TV",
                    "Best for a screen that's on all day. Takes about 30 minutes, most of it waiting.",
                  ],
                  [
                    "browser",
                    "A smart TV, Fire TV Stick or tablet",
                    "Uses its web browser. Takes about 5 minutes.",
                  ],
                ] as const
              ).map(([value, title, hint]) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setPath(value)}
                  className={`rounded-xl border px-4 py-3 text-left ${path === value ? "border-amber-500 bg-amber-500/10" : "border-[var(--line)]"}`}
                >
                  <span className="block text-base font-medium">{title}</span>
                  <span className="block text-sm text-[var(--muted)]">
                    {hint}
                  </span>
                </button>
              ))}
            </div>
          </section>

          {path === "pi" ? (
            <>
              <Step n={1} title="Gather what you need">
                <ul className="list-disc space-y-1 pl-5">
                  <li>
                    A Raspberry Pi (model 2, 3, 4 or 5) and its power plug
                  </li>
                  <li>A microSD memory card, 8 GB or bigger</li>
                  <li>
                    A computer that can take the memory card (or a USB card
                    reader)
                  </li>
                  <li>An HDMI cable to the TV</li>
                  <li>
                    A USB keyboard, just for setup (you can unplug it after)
                  </li>
                </ul>
              </Step>

              <Step n={2} title="Put the Pi software on the memory card">
                <p>
                  On your computer, download and open <b>Raspberry Pi Imager</b>{" "}
                  from{" "}
                  <a
                    className="text-amber-400 underline"
                    href="https://www.raspberrypi.com/software/"
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    raspberrypi.com/software
                  </a>
                  . Put the memory card in the computer.
                </p>
                <p>In Imager, choose these three things:</p>
                <Settings
                  rows={[
                    [
                      "Device",
                      "Your Raspberry Pi model (it's printed on the board)",
                    ],
                    [
                      "Operating system",
                      <>
                        <b>Raspberry Pi OS (other)</b>, then{" "}
                        <b>Raspberry Pi OS Lite</b>
                      </>,
                    ],
                    ["Storage", "Your memory card"],
                  ]}
                />
                <p>
                  Click <b>Next</b>. When it asks about settings, click{" "}
                  <b>Edit settings</b> and fill in:
                </p>
                <Settings
                  rows={[
                    [
                      "Hostname",
                      <>
                        <b>slipnote-tv</b>
                      </>,
                    ],
                    [
                      "Username",
                      <>
                        <b>pi</b>
                      </>,
                    ],
                    [
                      "Password",
                      "Pick one and write it down. You'll type it once on the TV.",
                    ],
                    [
                      "Wireless LAN",
                      "Your home Wi-Fi name and password (the same Wi-Fi as SlipNote)",
                    ],
                    ["Country", "US (or where you live)"],
                    ["Time zone", "Your time zone"],
                  ]}
                />
                <p>
                  Click <b>Save</b>, then <b>Yes</b>, then <b>Yes</b> again.
                  Wait until it says it&apos;s finished, then take the card out.
                </p>
              </Step>

              <Step n={3} title="Start the Pi">
                <ol className="list-decimal space-y-1 pl-5">
                  <li>Put the memory card in the Pi.</li>
                  <li>
                    Plug the Pi into the TV with the HDMI cable, and plug in the
                    keyboard.
                  </li>
                  <li>
                    Turn the TV to that HDMI input, then plug in the Pi&apos;s
                    power.
                  </li>
                </ol>
                <p>
                  After a minute or two, the TV shows{" "}
                  <span className="font-mono">slipnote-tv login:</span>. Type{" "}
                  <b>pi</b> and press Enter. Then type your password and press
                  Enter. (The password doesn&apos;t show as you type.
                  That&apos;s normal.)
                </p>
              </Step>

              <Step n={4} title="Type one line on the Pi">
                <label className="flex items-center gap-3 rounded-xl border border-[var(--line)] px-3 py-2">
                  <input
                    type="checkbox"
                    className="h-5 w-5 accent-amber-500"
                    checked={tall}
                    onChange={(e) => setTall(e.target.checked)}
                  />
                  <span>My TV hangs tall (turned on its side)</span>
                </label>
                <p>Type this exactly, then press Enter:</p>
                <Copyable
                  text={piLine}
                  label="Copy (if you're typing it from a computer)"
                />
                <p>
                  It asks for your password once more. After a few seconds the
                  screen shows a big code: type it in the next step.
                </p>
                {tall ? (
                  <p className="text-sm text-[var(--muted)]">
                    If the picture comes out upside down at the end, see
                    &ldquo;Something not working?&rdquo; below.
                  </p>
                ) : null}
              </Step>

              <Step
                n={5}
                title="Type the code from the TV"
                done={Boolean(connected)}
              >
                <p>Type the code the TV shows:</p>
                <ConnectScreen big onConnected={setConnected} />
                {connected ? (
                  <p>
                    Now the Pi installs everything by itself, which takes 10 to
                    20 minutes on an older Pi, and then restarts on its own.
                    When the calendar shows, you can unplug the keyboard and
                    tuck the Pi behind the TV.
                  </p>
                ) : null}
              </Step>
            </>
          ) : null}

          {path === "browser" ? (
            <>
              <Step n={1} title="Open the TV's web browser">
                <ul className="list-disc space-y-1 pl-5">
                  <li>
                    <b>Fire TV Stick:</b> install <b>Silk Browser</b> from the
                    Amazon app store, then open it.
                  </li>
                  <li>
                    <b>Samsung or LG TV:</b> open the <b>Internet</b> or{" "}
                    <b>Web Browser</b> app.
                  </li>
                  <li>
                    <b>Tablet or laptop:</b> open Chrome, Safari or Edge.
                  </li>
                </ul>
                <p className="text-sm text-[var(--muted)]">
                  The TV or tablet must be on the same Wi-Fi as SlipNote.
                </p>
              </Step>

              <Step n={2} title="Go to this address">
                <Copyable text={tvAddress} label="Copy address" />
                <p className="text-sm text-[var(--muted)]">
                  Type it into the browser&apos;s address bar (where you&apos;d
                  type a website), then press Enter or OK.
                </p>
              </Step>

              <Step
                n={3}
                title="Type the code from the TV"
                done={Boolean(connected)}
              >
                <p>The TV shows a big code. Type it here:</p>
                <ConnectScreen big onConnected={setConnected} />
              </Step>

              <Step n={4} title="Make it stay on">
                <ul className="list-disc space-y-1 pl-5">
                  <li>
                    Make the browser full screen (on Fire TV, use the
                    browser&apos;s menu; on a tablet, add it to the home
                    screen).
                  </li>
                  <li>
                    Turn off the TV&apos;s or tablet&apos;s sleep timer, or set
                    it as long as it goes.
                  </li>
                  <li>
                    SlipNote remembers this screen, so after a restart just open
                    the same address again.
                  </li>
                </ul>
              </Step>
            </>
          ) : null}

          <details className={`${card} mt-6`}>
            <summary className="cursor-pointer font-medium">
              Something not working?
            </summary>
            <ul className="mt-3 list-disc space-y-2 pl-5 text-sm">
              <li>
                <b>The Pi says it can&apos;t reach SlipNote:</b> the Pi must be
                on the same Wi-Fi as SlipNote. Run the Imager step again and
                check the Wi-Fi name and password (they&apos;re case sensitive).
              </li>
              <li>
                <b>&ldquo;Command not found&rdquo; or a typo:</b> check every
                character of the line, including the spaces and the | (on most
                keyboards it&apos;s Shift and the key above Enter).
              </li>
              <li>
                <b>The code on the TV doesn&apos;t work:</b> codes change every
                30 minutes. Use the one on the TV right now.
              </li>
              <li>
                <b>The TV says it isn&apos;t connected:</b> the screen was
                removed in SlipNote. A TV browser shows a new code by itself;
                type it in. For a Pi, run the line again as described in the
                next tip.
              </li>
              <li>
                <b>The picture is sideways or upside down, or you need to run
                the Pi line again:</b> plug the keyboard into the Pi, type{" "}
                <span className="font-mono">sudo slipnote-tv writable</span>{" "}
                and press Enter, then type{" "}
                <span className="font-mono">sudo reboot</span>. Sign in again
                (<b>pi</b> and your password) and type the line from step 4 again. To turn the picture the
                other way, use <span className="font-mono">270</span> instead
                of <span className="font-mono">90</span>. The Pi stays
                connected.
              </li>
            </ul>
          </details>
        </>
      ) : null}
    </div>
  );
}
