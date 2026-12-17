"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { DoorbellCheck } from "@/components/hub/DoorbellCheck";
import { Copyable, Step, guideCard as card } from "@/components/hub/GuideParts";
import { clientApi, setCsrfToken, type HubNestWire } from "@/lib/client-api";

const input = "w-full rounded-lg border border-[var(--line)] bg-[var(--background)] px-3 py-2 font-mono text-sm";
const button = "rounded-lg bg-amber-500 px-4 py-2 text-sm font-medium text-stone-950 disabled:opacity-50";
const ext = "text-amber-400 underline";

const EVENT_WORDS: Record<string, string> = { ring: "a doorbell ring", person: "a person", motion: "movement" };

function Field({
  label,
  value,
  onChange,
  placeholder,
  type,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  type?: string;
}) {
  return (
    <label className="block text-sm">
      {label}
      <input
        className={`${input} mt-1`}
        value={value}
        type={type}
        autoComplete="off"
        spellCheck={false}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  );
}

/** Step-by-step: connect a Google Nest doorbell to the TV hub through Google's Device Access. */
export default function DoorbellSetupPage() {
  const [nest, setNest] = useState<HubNestWire | null>(null);
  const [isAdmin, setIsAdmin] = useState<boolean | null>(null);
  const [cloud, setCloud] = useState("");
  const [clientId, setClientId] = useState("");
  const [clientSecret, setClientSecret] = useState("");
  const [projectId, setProjectId] = useState("");
  const [pasted, setPasted] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [signInUrl, setSignInUrl] = useState("");
  const [doorbellOn, setDoorbellOn] = useState<boolean | null>(null);
  // Bumped when a change starts and again when its answer arrives: a status read that began before
  // either (and so may have read the row before the change was saved) is out of date.
  const generation = useRef(0);
  const changing = () => ++generation.current;
  // The server turns the TV's doorbell off when the connection is reset; show what it really is now.
  // Reads and writes of the TV setting go one at a time, in the order they were asked for, so a read
  // always sees the writes before it. Each answer is shown as it comes (so in that same order, and a
  // later failed read can't hide a write that worked). A disconnect bumps doorbellReset: answers to
  // requests that started before it are dropped.
  const doorbellReset = useRef(0);
  const doorbellQueue = useRef<Promise<unknown>>(Promise.resolve());
  const applyDoorbellOn = (op: () => Promise<{ settings: { doorbellEnabled: boolean } }>) => {
    const epoch = doorbellReset.current;
    const run = doorbellQueue.current.then(op, op);
    doorbellQueue.current = run.catch(() => undefined);
    return run.then((r) => {
      if (epoch === doorbellReset.current) setDoorbellOn(r.settings.doorbellEnabled);
    });
  };
  const refreshDoorbellOn = () => applyDoorbellOn(() => clientApi.hubSettings()).catch(() => undefined);

  const load = useCallback(async () => {
    const me = await clientApi.me();
    if (me.csrfToken) setCsrfToken(me.csrfToken);
    setIsAdmin(me.user.role === "ADMIN");
    const r = await clientApi.hubNest();
    setNest(r.nest);
    setCloud(r.nest.cloudProjectId);
    setClientId(r.nest.clientId);
    setProjectId(r.nest.projectId);
    await applyDoorbellOn(() => clientApi.hubSettings());
  }, []);

  useEffect(() => {
    const t = setTimeout(() => {
      load().catch((e) => {
        // Only a lost sign-in goes to the login page; anything else is shown here.
        if (e instanceof Error && /sign in|unauthori[sz]ed|not signed/i.test(e.message)) window.location.href = "/login";
        else setMsg({ ok: false, text: e instanceof Error ? e.message : "Couldn't load the doorbell settings." });
      });
    }, 0);
    return () => clearTimeout(t);
  }, [load]);

  // While waiting for a test ring, look for it every few seconds.
  const waitingForEvent = Boolean(nest?.eventsReady && !nest.lastEventAt);
  useEffect(() => {
    if (!waitingForEvent) return;
    let live = true;
    const t = setInterval(() => {
      const gen = generation.current;
      clientApi
        .hubNest()
        .then((r) => {
          if (live && gen === generation.current) setNest(r.nest);
        })
        .catch(() => undefined);
    }, 5_000);
    return () => {
      live = false;
      clearInterval(t);
    };
  }, [waitingForEvent]);

  async function saveDetails(body: Parameters<typeof clientApi.patchHubNest>[0]) {
    setMsg(null);
    setBusy(true);
    changing();
    try {
      const r = await clientApi.patchHubNest(body);
      setNest(r.nest);
      void refreshDoorbellOn();
      setMsg({ ok: true, text: "Saved." });
      return true;
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : "Couldn't save" });
      return false;
    } finally {
      changing();
      setBusy(false);
    }
  }

  async function signIn() {
    setMsg(null);
    setSignInUrl("");
    // Open the window right away (browsers block windows opened after waiting), then send it to Google.
    const win = window.open("about:blank", "_blank");
    try {
      const { url } = await clientApi.hubNestSignInUrl();
      if (win) {
        win.opener = null;
        win.location.href = url;
      } else {
        setSignInUrl(url);
      }
    } catch (e) {
      win?.close();
      setMsg({ ok: false, text: e instanceof Error ? e.message : "Couldn't start the sign-in" });
    }
  }

  async function finish() {
    setMsg(null);
    setBusy(true);
    changing();
    try {
      const r = await clientApi.finishHubNest(pasted);
      setNest(r.nest);
      void refreshDoorbellOn();
      setPasted("");
      setMsg(r.nest.hasDoorbell ? { ok: true, text: `Found ${r.nest.deviceLabel}!` } : { ok: false, text: r.nest.lastError || "No doorbell found." });
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : "Couldn't finish the sign-in" });
    } finally {
      changing();
      setBusy(false);
    }
  }

  if ((isAdmin === null || !nest) && msg && !msg.ok) {
    return (
      <div className="mx-auto max-w-md px-5 pt-10">
        <p className="text-rose-400">{msg.text}</p>
        <div className="mt-3 flex gap-3 text-sm">
          <button
            type="button"
            className="rounded-lg border border-[var(--line)] px-3 py-1.5"
            onClick={() => {
              setMsg(null);
              load().catch((e) => setMsg({ ok: false, text: e instanceof Error ? e.message : "Couldn't load the doorbell settings." }));
            }}
          >
            Try again
          </button>
          <Link href="/tv-hub" className="rounded-lg border border-[var(--line)] px-3 py-1.5">
            Back to TV hub
          </Link>
        </div>
      </div>
    );
  }
  if (isAdmin === null || !nest) return <div className="mx-auto max-w-md px-5 pt-10 text-[var(--muted)]">Loading…</div>;

  const p = encodeURIComponent(nest.cloudProjectId);
  const cloudLink = (path: string) => `https://console.cloud.google.com/${path}${path.includes("?") ? "&" : "?"}project=${p}`;
  const haveCloud = nest.cloudProjectId !== "";
  const haveClient = nest.clientId !== "" && nest.clientSecretSet;
  const haveProject = nest.projectId !== "";

  return (
    <div className="mx-auto min-h-dvh max-w-md px-5 pb-28 pt-10 md:max-w-2xl md:px-10 md:pt-14">
      <Link href="/tv-hub" className="text-sm text-amber-400">
        ← TV hub
      </Link>
      <h1 className="mt-2 text-[28px] font-semibold tracking-tight">Connect the doorbell</h1>
      <p className="mt-1 text-[15px] text-[var(--muted)]">
        This links your Nest doorbell to SlipNote through Google&rsquo;s own developer program. It&rsquo;s a one-time job of about 20 minutes, easiest
        on a computer. Everything stays in your own Google account.
      </p>

      {!isAdmin ? <p className={`${card} mt-6`}>Ask the person who set up SlipNote (an admin) to connect the doorbell.</p> : null}
      {msg ? (
        <p className={`mt-4 rounded-xl px-4 py-3 text-sm ${msg.ok ? "bg-emerald-500/15 text-emerald-200" : "bg-rose-500/15 text-rose-200"}`}>{msg.text}</p>
      ) : null}

      {isAdmin ? (
        <>
          <Step n={1} title="What you need">
            <ul className="list-disc space-y-1 pl-5">
              <li>Your Nest doorbell, already working in the Google Home app.</li>
              <li>The Google account that owns it.</li>
              <li>A card for Google&rsquo;s one-time $5 developer fee.</li>
            </ul>
          </Step>

          <Step n={2} title="Make a Google Cloud project" done={haveCloud}>
            <p>
              Open{" "}
              <a className={ext} href="https://console.cloud.google.com/projectcreate" target="_blank" rel="noreferrer">
                Google Cloud: New project
              </a>
              . Name it <b>SlipNote</b> and click <b>Create</b>. (If it asks, agree to the terms first.)
            </p>
            <p>Under the name, Google shows a <b>Project ID</b> (like slipnote-123456). Type it here:</p>
            <Field label="Google Cloud project ID" value={cloud} onChange={setCloud} placeholder="slipnote-123456" />
            <button type="button" className={button} disabled={busy || !cloud.trim()} onClick={() => void saveDetails({ cloudProjectId: cloud.trim() })}>
              Save
            </button>
          </Step>

          {haveCloud ? (
            <>
              <Step n={3} title="Turn on two Google services">
                <p>Open each link and click the blue <b>Enable</b> button:</p>
                <ol className="list-decimal space-y-1 pl-5">
                  <li>
                    <a className={ext} href={cloudLink("apis/library/smartdevicemanagement.googleapis.com")} target="_blank" rel="noreferrer">
                      Smart Device Management API
                    </a>
                  </li>
                  <li>
                    <a className={ext} href={cloudLink("apis/library/pubsub.googleapis.com")} target="_blank" rel="noreferrer">
                      Cloud Pub/Sub API
                    </a>{" "}
                    (this carries the doorbell alerts)
                  </li>
                </ol>
              </Step>

              <Step n={4} title="Set up the Google sign-in screen">
                <ol className="list-decimal space-y-2 pl-5">
                  <li>
                    Open{" "}
                    <a className={ext} href={cloudLink("auth/overview")} target="_blank" rel="noreferrer">
                      Google Auth Platform
                    </a>{" "}
                    and click <b>Get started</b>.
                  </li>
                  <li>
                    App name <b>SlipNote</b>, your email, then <b>External</b>, your email again, tick the agreement and click <b>Create</b>.
                  </li>
                  <li>
                    Open <b>Audience</b> and click <b>Publish app</b>, then <b>Confirm</b>. (Skipping this makes Google sign the doorbell out every 7
                    days.)
                  </li>
                </ol>
              </Step>

              <Step n={5} title="Make SlipNote's Google key" done={haveClient}>
                <ol className="list-decimal space-y-2 pl-5">
                  <li>
                    Open{" "}
                    <a className={ext} href={cloudLink("auth/clients")} target="_blank" rel="noreferrer">
                      Clients
                    </a>{" "}
                    and click <b>Create client</b>.
                  </li>
                  <li>
                    Application type <b>Web application</b>, name <b>SlipNote</b>.
                  </li>
                  <li>
                    Under <b>Authorized redirect URIs</b> click <b>Add URI</b> and type exactly:
                    <Copyable text="https://www.google.com" label="Copy" />
                  </li>
                  <li>
                    Click <b>Create</b>. Copy the <b>Client ID</b> and <b>Client secret</b> into these boxes:
                  </li>
                </ol>
                <Field label="Client ID" value={clientId} onChange={setClientId} placeholder="….apps.googleusercontent.com" />
                <Field
                  label="Client secret"
                  type="password"
                  value={clientSecret}
                  onChange={setClientSecret}
                  placeholder={nest.clientSecretSet ? "Saved. Type a new one to change it." : "GOCSPX-…"}
                />
                <button
                  type="button"
                  className={button}
                  disabled={busy || !clientId.trim() || (!clientSecret.trim() && !nest.clientSecretSet)}
                  onClick={() =>
                    void saveDetails({ clientId: clientId.trim(), ...(clientSecret.trim() ? { clientSecret: clientSecret.trim() } : {}) }).then((ok) => {
                      if (ok) setClientSecret("");
                    })
                  }
                >
                  Save
                </button>
              </Step>
            </>
          ) : null}

          {haveCloud && haveClient ? (
            <Step n={6} title="Join Device Access ($5, one time)" done={haveProject}>
              <ol className="list-decimal space-y-2 pl-5">
                <li>
                  Open the{" "}
                  <a className={ext} href="https://console.nest.google.com/device-access" target="_blank" rel="noreferrer">
                    Device Access Console
                  </a>
                  , sign in with the account that owns the doorbell, accept the terms and pay the $5.
                </li>
                <li>
                  Click <b>Create project</b>. Name it <b>SlipNote</b>, and when it asks for an OAuth client ID, paste:
                  <Copyable text={nest.clientId} label="Copy client ID" />
                </li>
                <li>
                  When it asks about events, leave them <b>off</b> for now (SlipNote sets them up in step 8). Click <b>Create project</b>.
                </li>
                <li>Copy the <b>Project ID</b> it shows (letters and numbers with dashes) into this box:</li>
              </ol>
              <Field label="Device Access project ID" value={projectId} onChange={setProjectId} placeholder="1a2b3c4d-5e6f-…" />
              <button type="button" className={button} disabled={busy || !projectId.trim()} onClick={() => void saveDetails({ projectId: projectId.trim() })}>
                Save
              </button>
            </Step>
          ) : null}

          {haveCloud && haveClient && haveProject ? (
            <Step n={7} title="Let SlipNote see the doorbell" done={nest.hasDoorbell}>
              <ol className="list-decimal space-y-2 pl-5">
                <li>
                  <button type="button" className={button} onClick={() => void signIn()}>
                    Sign in with Google
                  </button>
                  {signInUrl ? (
                    <span className="ml-3">
                      The window was blocked.{" "}
                      <a className="underline" href={signInUrl} target="_blank" rel="noopener noreferrer">
                        Open Google sign-in
                      </a>
                    </span>
                  ) : null}
                </li>
                <li>
                  Pick your home, turn on the <b>doorbell</b> and click <b>Next</b>. Choose your Google account.
                </li>
                <li>
                  Google then shows a warning page, <b>&ldquo;Google hasn&rsquo;t verified this app&rdquo;</b>. That&rsquo;s expected: the
                  &ldquo;app&rdquo; is the one you made yourself in step 4, and only your SlipNote uses it. Don&rsquo;t click <b>Back to
                  safety</b>. Click the small <b>Go to SlipNote (unsafe)</b> link in the red box (on some screens, click <b>Advanced</b>{" "}
                  first to see it). Then tick every box it asks about and click <b>Continue</b>.
                </li>
                <li>
                  You end up on a plain Google search page. Copy the <b>whole address</b> from the address bar (it starts with
                  https://www.google.com/?code=) and paste it here:
                </li>
              </ol>
              <Field label="The address from the Google page" value={pasted} onChange={setPasted} placeholder="https://www.google.com/?code=…" />
              <button type="button" className={button} disabled={busy || !pasted.trim()} onClick={() => void finish()}>
                {busy ? "Connecting…" : "Finish"}
              </button>
              {nest.hasDoorbell ? (
                <p className="text-emerald-300">
                  Connected to <b>{nest.deviceLabel}</b>.
                </p>
              ) : null}
            </Step>
          ) : null}

          {nest.hasDoorbell ? (
            <Step n={8} title="Turn on doorbell alerts" done={Boolean(nest.lastEventAt)}>
              {nest.topic ? (
                <>
                  <p>SlipNote made a channel in your Google Cloud project for the alerts. Copy its name:</p>
                  <Copyable text={nest.topic} label="Copy" />
                  <ol className="list-decimal space-y-2 pl-5">
                    <li>
                      In the{" "}
                      <a className={ext} href="https://console.nest.google.com/device-access" target="_blank" rel="noreferrer">
                        Device Access Console
                      </a>
                      , open the SlipNote project.
                    </li>
                    <li>
                      Next to <b>Pub/Sub topic</b>, click the three dots, then <b>Enable events with PubSub topic</b>. Paste the name and click{" "}
                      <b>Add &amp; Validate</b>.
                    </li>
                    <li>Press your doorbell (or walk past it). This page shows it here within a few seconds.</li>
                  </ol>
                  {nest.lastEventAt ? (
                    <p className="text-emerald-300">
                      Working! Last heard {EVENT_WORDS[nest.lastEventType] ?? "an event"} at {new Date(nest.lastEventAt).toLocaleTimeString()}.
                    </p>
                  ) : (
                    <p className="text-[var(--muted)]">Waiting for the doorbell…</p>
                  )}
                </>
              ) : (
                <p className="text-rose-300">
                  {nest.lastError || "The alert channel isn't set up yet."} Check step 3, then do step 7 again (sign in and paste the address).
                </p>
              )}
            </Step>
          ) : null}

          {nest.hasDoorbell ? (
            <Step n={9} title="Show it on the TV" done={Boolean(doorbellOn)}>
              <label className="flex items-center gap-3">
                <input
                  type="checkbox"
                  className="h-5 w-5 accent-amber-500"
                  checked={Boolean(doorbellOn)}
                  onChange={(e) => {
                    const v = e.target.checked;
                    applyDoorbellOn(() => clientApi.patchHubSettings({ doorbellEnabled: v })).catch((err) => setMsg({ ok: false, text: err instanceof Error ? err.message : "Couldn't save" }));
                  }}
                />
                <span>Show the doorbell on the TV</span>
              </label>
              <p className="text-sm text-[var(--muted)]">
                Pick what makes the screen flash, and whether the small door view stays up all day, on the{" "}
                <Link href="/tv-hub" className="text-amber-400">
                  TV hub page
                </Link>
                .
              </p>
              {doorbellOn ? (
                <div className="space-y-2 border-t border-[var(--line)] pt-3">
                  <p className="font-medium">Doorbell check</p>
                  <p className="text-sm text-[var(--muted)]">
                    Door view not working? Press this, wait about 30 seconds, and send a screenshot of the list. It shows
                    which step breaks.
                  </p>
                  <DoorbellCheck />
                </div>
              ) : null}
            </Step>
          ) : null}

          {nest.signedIn ? (
            <section className={`${card} mt-6`}>
              <h2 className="font-medium">Disconnect</h2>
              <p className="mt-1 text-sm text-[var(--muted)]">Stops the doorbell showing on the TV. Your Google projects stay as they are.</p>
              <button
                type="button"
                className="mt-2 rounded-lg border border-rose-400/50 px-3 py-1.5 text-sm text-rose-300"
                disabled={busy}
                onClick={() => {
                  setBusy(true);
                  setMsg(null);
                  changing();
                  doorbellReset.current++; // a settings read still on its way is now out of date
                  clientApi
                    .disconnectHubNest()
                    .then((r) => {
                      changing(); // before setNest: a poll answering in between is then dropped
                      setNest(r.nest);
                      doorbellReset.current++;
                      setDoorbellOn(false);
                      setMsg({ ok: true, text: "The doorbell is disconnected." });
                    })
                    .catch((e) => setMsg({ ok: false, text: e instanceof Error ? e.message : "Couldn't disconnect. Try again." }))
                    .finally(() => {
                      changing();
                      setBusy(false);
                    });
                }}
              >
                Disconnect the doorbell
              </button>
            </section>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
