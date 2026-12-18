"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ConnectScreen } from "@/components/hub/ConnectScreen";
import { Copyable, Settings, Step, guideCard as card } from "@/components/hub/GuideParts";
import { clientApi, setCsrfToken } from "@/lib/client-api";

type Path = "pi" | "pc" | "windows" | "browser" | null;

export default function TvSetupPage() {
  const [isAdmin, setIsAdmin] = useState<boolean | null>(null);
  const [path, setPath] = useState<Path>(null);
  const [origin, setOrigin] = useState("");
  const [tall, setTall] = useState(true);
  const [sleepOn, setSleepOn] = useState(true);
  const [sleepAt, setSleepAt] = useState("00:00");
  const [wakeAt, setWakeAt] = useState("05:30");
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
  // Debian comes with wget, not curl.
  const pcArgs = [
    ...(tall ? ["--rotate", "90"] : []),
    ...(sleepOn && sleepAt && wakeAt && sleepAt !== wakeAt ? ["--sleep", sleepAt, "--wake", wakeAt] : []),
  ];
  // Linux Mint and Debian both come with wget; -nv still shows an error if the download fails.
  const pcLine = `wget -nv -O- ${origin}/pi | sudo bash${pcArgs.length ? ` -s -- ${pcArgs.join(" ")}` : ""}`;
  const tvAddress = `${origin}/tv`;
  // Windows PowerShell's own download-and-run; works on Windows 10 and 11 without installing anything.
  const winLine = `irm ${origin}/pi/windows | iex`;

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
                    "pc",
                    "An Intel NUC or other small PC behind the TV",
                    "Smoother than a Pi, and good for an old mini PC. Uses Linux Mint. Takes about 45 minutes, most of it waiting.",
                  ],
                  [
                    "windows",
                    "A Windows laptop, PC or Surface",
                    "Keeps Windows and uses Microsoft Edge. Takes about 10 minutes.",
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

          {path === "pc" ? (
            <>
              <Step n={1} title="Gather what you need">
                <ul className="list-disc space-y-1 pl-5">
                  <li>The Intel NUC (or other small PC) and its power plug</li>
                  <li>A USB stick, 8 GB or bigger (it gets wiped)</li>
                  <li>A computer to prepare the USB stick</li>
                  <li>An HDMI cable to the TV</li>
                  <li>A USB keyboard and mouse, just for setup</li>
                  <li>
                    A network cable to your router is easiest. Wi-Fi works too.
                  </li>
                </ul>
                <p className="text-sm text-[var(--muted)]">
                  Everything on the PC gets erased, so copy off anything you
                  want to keep first. Already have Linux Mint on it? Skip to
                  step 4.
                </p>
              </Step>

              <Step n={2} title="Make a Linux Mint USB stick">
                <p>
                  On your computer, download Linux Mint from{" "}
                  <a
                    className="text-amber-400 underline"
                    href="https://linuxmint.com/download.php"
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    linuxmint.com/download.php
                  </a>{" "}
                  (the <b>Cinnamon Edition</b>; the file ends in{" "}
                  <span className="font-mono">.iso</span>).
                </p>
                <p>
                  Open <b>Raspberry Pi Imager</b> (from{" "}
                  <a
                    className="text-amber-400 underline"
                    href="https://www.raspberrypi.com/software/"
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    raspberrypi.com/software
                  </a>
                  ; it works for PCs too) and choose:
                </p>
                <Settings
                  rows={[
                    ["Device", "No filtering"],
                    [
                      "Operating system",
                      <>
                        <b>Use custom</b>, then the Linux Mint file you
                        downloaded
                      </>,
                    ],
                    ["Storage", "Your USB stick"],
                  ]}
                />
                <p>
                  Click <b>Next</b>, then <b>No</b> when it asks about settings,
                  then <b>Yes</b>. Wait until it&apos;s finished.
                </p>
              </Step>

              <Step n={3} title="Install Linux Mint on the PC">
                <ol className="list-decimal space-y-1 pl-5">
                  <li>
                    Plug the PC into the TV, plug in the keyboard, mouse,
                    network cable and the USB stick, then turn the PC on.
                  </li>
                  <li>
                    Right away, tap <b>F10</b> again and again (on an Intel NUC;
                    other PCs use F12, F11 or Esc) until a boot menu shows.
                    Pick the USB stick, then <b>Start Linux Mint</b>.
                  </li>
                  <li>
                    On the desktop that appears, double-click{" "}
                    <b>Install Linux Mint</b> and answer with these:
                  </li>
                </ol>
                <Settings
                  rows={[
                    ["Language and keyboard", "Yours"],
                    ["Multimedia codecs", "Tick the box"],
                    [
                      "Installation type",
                      <>
                        <b>Erase disk and install Linux Mint</b>, then{" "}
                        <b>Install Now</b> and <b>Continue</b>
                      </>,
                    ],
                    ["Where are you?", "Your time zone"],
                    ["Your name", "Anything"],
                    ["Computer's name", <b key="h">slipnote-tv</b>],
                    ["Username", <b key="u">pi</b>],
                    [
                      "Password",
                      "Pick one and write it down. You'll type it in step 5.",
                    ],
                  ]}
                />
                <p>
                  When it says the installation is complete, click{" "}
                  <b>Restart Now</b>, take out the USB stick when it asks, and
                  press Enter.
                </p>
              </Step>

              <Step n={4} title="Make the PC start by itself">
                <p>
                  So the PC comes back on after a power cut, restart it and tap{" "}
                  <b>F2</b> (on an Intel NUC) to open its settings. Find{" "}
                  <b>Power</b>, then <b>After Power Failure</b>, and choose{" "}
                  <b>Power On</b>. Press <b>F10</b> to save and leave.
                </p>
                <p className="text-sm text-[var(--muted)]">
                  Plug the PC into an outlet that stays on. If the TV is on a
                  plug-in timer, only the TV goes on the timer.
                </p>
              </Step>

              <Step n={5} title="Type one line on the PC">
                <p>
                  Sign in to Linux Mint, click the menu in the bottom corner,
                  and open <b>Terminal</b> (or press <b>Ctrl</b>+<b>Alt</b>+
                  <b>T</b>).
                </p>
                <label className="flex items-center gap-3 rounded-xl border border-[var(--line)] px-3 py-2">
                  <input
                    type="checkbox"
                    className="h-5 w-5 accent-amber-500"
                    checked={tall}
                    onChange={(e) => setTall(e.target.checked)}
                  />
                  <span>My TV hangs tall (turned on its side)</span>
                </label>
                <div className="rounded-xl border border-[var(--line)] px-3 py-2">
                  <label className="flex items-center gap-3">
                    <input
                      type="checkbox"
                      className="h-5 w-5 accent-amber-500"
                      checked={sleepOn}
                      onChange={(e) => setSleepOn(e.target.checked)}
                    />
                    <span>Sleep at night (saves power, rests the TV)</span>
                  </label>
                  {sleepOn ? (
                    <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
                      <label className="flex items-center gap-2">
                        Sleep at
                        <input
                          type="time"
                          className="rounded-lg border border-[var(--line)] bg-[var(--background)] px-2 py-1"
                          value={sleepAt}
                          onChange={(e) => setSleepAt(e.target.value)}
                        />
                      </label>
                      <label className="flex items-center gap-2">
                        wake at
                        <input
                          type="time"
                          className="rounded-lg border border-[var(--line)] bg-[var(--background)] px-2 py-1"
                          value={wakeAt}
                          onChange={(e) => setWakeAt(e.target.value)}
                        />
                      </label>
                    </div>
                  ) : null}
                </div>
                <p>
                  Type this exactly in the Terminal, then press Enter (or copy
                  it here and paste it there with <b>Ctrl</b>+<b>Shift</b>+
                  <b>V</b>):
                </p>
                <Copyable text={pcLine} label="Copy" />
                <p>
                  It asks for your password (it doesn&apos;t show as you type;
                  that&apos;s normal). After a few seconds it shows a big code:
                  type it in the next step.
                </p>
              </Step>

              <Step
                n={6}
                title="Type the code from the TV"
                done={Boolean(connected)}
              >
                <p>Type the code the TV shows:</p>
                <ConnectScreen big onConnected={setConnected} />
                {connected ? (
                  <p>
                    Now the PC installs everything by itself, which takes 5 to
                    15 minutes, and then restarts straight into SlipNote (the
                    Linux Mint desktop no longer shows). You can unplug the
                    keyboard and mouse and tuck the PC behind the TV.
                  </p>
                ) : null}
              </Step>
            </>
          ) : null}

          {path === "windows" ? (
            <>
              <Step n={1} title="Gather what you need">
                <ul className="list-disc space-y-1 pl-5">
                  <li>The Windows laptop, PC or Surface, plugged in to power</li>
                  <li>It must be on the same Wi-Fi as SlipNote</li>
                  <li>An HDMI cable (or adapter) if it shows on a TV; skip it if the laptop&apos;s own screen is the display</li>
                </ul>
              </Step>

              <Step n={2} title="Show it on the TV">
                <ul className="list-disc space-y-1 pl-5">
                  <li>
                    Plug the HDMI cable into the TV, press the <b>Windows key</b>+<b>P</b>, and choose{" "}
                    <b>Second screen only</b>.
                  </li>
                  <li>
                    TV hangs tall? Open <b>Settings</b>, then <b>System</b>, then <b>Display</b>, and set{" "}
                    <b>Display orientation</b> to <b>Portrait</b>. Click <b>Keep changes</b>.
                  </li>
                </ul>
              </Step>

              <Step n={3} title="Type one line">
                <p>
                  Right-click the <b>Start</b> button (the Windows logo) and choose{" "}
                  <b>Windows PowerShell (Admin)</b> or <b>Terminal (Admin)</b>. Click <b>Yes</b> when Windows asks.
                </p>
                <p>Type this exactly, then press Enter (or copy it here, and right-click in the blue window to paste it):</p>
                <Copyable text={winLine} label="Copy" />
                <p>
                  After a few seconds SlipNote opens full screen and shows a big code. From now on it opens by itself
                  every time Windows starts, and the screen no longer goes to sleep while plugged in.
                </p>
              </Step>

              <Step n={4} title="Type the code from the screen" done={Boolean(connected)}>
                <p>Type the code the screen shows:</p>
                <ConnectScreen big onConnected={setConnected} />
              </Step>

              <Step n={5} title="Optional: start without a password">
                <p>So SlipNote comes back by itself after a restart or a power cut:</p>
                <ol className="list-decimal space-y-1 pl-5">
                  <li>
                    Open <b>Settings</b>, then <b>Accounts</b>, then <b>Sign-in options</b>. Turn off{" "}
                    <b>Only allow Windows Hello sign-in</b> if you see it, and set{" "}
                    <b>If you&apos;ve been away, when should Windows require you to sign in again?</b> to <b>Never</b>.
                  </li>
                  <li>
                    Press the <b>Windows key</b>+<b>R</b>, type <span className="font-mono">netplwiz</span> and press
                    Enter.
                  </li>
                  <li>
                    Untick <b>Users must enter a user name and password to use this computer</b>, click <b>OK</b>, and
                    type your password twice.
                  </li>
                </ol>
                <p className="text-sm text-[var(--muted)]">
                  To use the laptop normally, press <b>Alt</b>+<b>F4</b> to close SlipNote. To stop it opening by
                  itself, run the same kind of window and type{" "}
                  <span className="font-mono">irm &quot;{origin}/pi/windows?undo=1&quot; | iex</span>.
                </p>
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

              <Step n={5} title="Optional: an old tablet on the wall">
                <p>
                  For a Fire tablet or other Android tablet that should stay on
                  by itself and wake when someone walks up, use{" "}
                  <b>Fully Kiosk Browser</b> instead of Silk (download it on the
                  tablet from{" "}
                  <a
                    className="text-amber-400 underline"
                    href="https://www.fully-kiosk.com/"
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    fully-kiosk.com
                  </a>
                  ). In its settings:
                </p>
                <Settings
                  rows={[
                    ["Start URL", <span key="a" className="font-mono">{tvAddress}</span>],
                    ["Device Management", <><b>Keep Screen On</b>: on</>],
                    [
                      "Motion Detection",
                      <>
                        <b>Enable Visual Motion Detection</b>: on (uses the
                        tablet&apos;s front camera, on the tablet only)
                      </>,
                    ],
                    [
                      "Advanced Web Settings",
                      <>
                        <b>Enable JavaScript Interface</b>: on
                      </>,
                    ],
                  ]}
                />
                <p className="text-sm text-[var(--muted)]">
                  Motion detection and the JavaScript interface need Fully&apos;s
                  one-time PLUS license for that tablet. Without it the tablet
                  still works; it just stays awake. Then, in SlipNote, open TV
                  hub, Screens, <b>Customize</b> next to the tablet, pick{" "}
                  <b>Small tablet</b> and turn <b>Wake on motion</b> on.
                </p>
              </Step>
            </>
          ) : null}

          <details className={`${card} mt-6`}>
            <summary className="cursor-pointer font-medium">
              Something not working?
            </summary>
            <ul className="mt-3 list-disc space-y-2 pl-5 text-sm">
              <li>
                <b>The PC says this needs Linux Mint or Debian:</b> it was set
                up with another system (such as Ubuntu). Make the Linux Mint
                stick and start again from step 2.
              </li>
              <li>
                <b>The PC says it can&apos;t reach SlipNote:</b> check its
                network cable (or its Wi-Fi in Linux Mint) and that it&apos;s on
                the same network as SlipNote.
              </li>
              <li>
                <b>Check the PC wakes up by itself:</b> plug in the keyboard,
                press Ctrl+Alt+F2, sign in, and type{" "}
                <span className="font-mono">sudo slipnote-tv sleep-test</span>.
                The screen goes dark for a minute and comes back. If it
                doesn&apos;t, press the power button, and in the PC&apos;s
                settings (F2) turn on any &ldquo;Wake on RTC&rdquo; or
                &ldquo;Wake system from S3&rdquo; option.
              </li>
              <li>
                <b>Want the Linux Mint desktop back:</b> press Ctrl+Alt+F2,
                sign in, and type{" "}
                <span className="font-mono">sudo slipnote-tv desktop</span>,
                then <span className="font-mono">sudo reboot</span>.
              </li>
              <li>
                <b>The PC doesn&apos;t show a boot menu:</b> turn it off, then
                hold the power button for 3 seconds until it beeps or a menu
                shows, or look up your PC model&apos;s boot menu key.
              </li>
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
                connected. On a PC, press Ctrl+Alt+F2, sign in, and type the line
                from step 5 again.
              </li>
            </ul>
          </details>
        </>
      ) : null}
    </div>
  );
}
