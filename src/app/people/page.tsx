"use client";

import { useCallback, useEffect, useState } from "react";
import { clientApi, setCsrfToken, type PersonWire } from "@/lib/client-api";

const ROLE_LABEL: Record<"ADMIN" | "MEMBER" | "CHILD", string> = {
  ADMIN: "Parent (admin)",
  MEMBER: "Family member",
  CHILD: "Child",
};

export default function PeoplePage() {
  const [state, setState] = useState<"loading" | "denied" | "ready">("loading");
  const [me, setMe] = useState("");
  const [people, setPeople] = useState<PersonWire[]>([]);
  const [kids, setKids] = useState<{ id: string; name: string }[]>([]);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [secret, setSecret] = useState<{ name: string; kind: "PIN" | "PASSWORD"; value: string; login: string } | null>(null);
  const [copied, setCopied] = useState(false);

  const [name, setName] = useState("");
  const [login, setLogin] = useState("");
  const [role, setRole] = useState<"ADMIN" | "MEMBER" | "CHILD">("MEMBER");
  const [credential, setCredential] = useState<"PIN" | "PASSWORD">("PIN");
  const [pin, setPin] = useState("");
  const [resetting, setResetting] = useState<string | null>(null);
  const [resetPin, setResetPin] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editLogin, setEditLogin] = useState("");

  const load = useCallback(async () => {
    const who = await clientApi.me();
    if (who.csrfToken) setCsrfToken(who.csrfToken);
    if (who.user.role !== "ADMIN") {
      setState("denied");
      return;
    }
    const r = await clientApi.people();
    setMe(r.me);
    setPeople(r.users);
    setKids(r.children);
    setState("ready");
  }, []);

  useEffect(() => {
    load().catch(() => {
      window.location.href = "/login";
    });
  }, [load]);

  const fail = (e: unknown) => setMsg({ ok: false, text: e instanceof Error ? e.message : "Something went wrong" });

  async function add(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null);
    try {
      const r = await clientApi.addPerson({
        name,
        login,
        role,
        credential,
        ...(credential === "PIN" && pin.trim() ? { pin: pin.trim() } : {}),
      });
      const value = r.pin ?? r.temporaryPassword;
      if (value) {
        setSecret({ name: r.user.name, kind: r.pin ? "PIN" : "PASSWORD", value, login: r.user.login });
      } else {
        setSecret(null);
        setMsg({ ok: true, text: `${r.user.name} was added. They sign in as "${r.user.login}" with the PIN you chose.` });
      }
      setName("");
      setLogin("");
      setPin("");
      setRole("MEMBER");
      setCredential("PIN");
      await load();
    } catch (err) {
      fail(err);
    }
  }

  async function reset(p: PersonWire, typedPin?: string) {
    if (p.credentialType !== "PIN" && !window.confirm(`Give ${p.name} a new password? Their old one stops working.`)) return;
    try {
      const r = await clientApi.resetPersonPassword(p.id, typedPin?.trim() || undefined);
      const value = r.pin ?? r.temporaryPassword;
      if (value) setSecret({ name: p.name, kind: r.pin ? "PIN" : "PASSWORD", value, login: p.login });
      else setMsg({ ok: true, text: `${p.name}'s PIN was changed.` });
      if (value) setMsg(null);
      setResetting(null);
      setResetPin("");
      await load();
    } catch (err) {
      fail(err);
    }
  }

  async function remove(p: PersonWire) {
    if (
      !window.confirm(
        `Remove ${p.name}? This also deletes the notes, sent slips and surprise notes they wrote. This can't be undone.`,
      )
    )
      return;
    try {
      await clientApi.removePerson(p.id);
      setMsg({ ok: true, text: `${p.name} was removed.` });
      await load();
    } catch (err) {
      fail(err);
    }
  }

  async function setPersonRole(p: PersonWire, next: "ADMIN" | "MEMBER" | "CHILD") {
    try {
      await clientApi.updatePerson(p.id, { role: next });
      await load();
    } catch (err) {
      fail(err);
    }
  }

  async function linkChores(p: PersonWire, childProfileId: string) {
    try {
      await clientApi.updatePerson(p.id, { childProfileId: childProfileId || null });
      setMsg({ ok: true, text: childProfileId ? `${p.name} will see those chores when they sign in.` : "Chores disconnected." });
      await load();
    } catch (err) {
      fail(err);
    }
  }

  async function saveEdit(p: PersonWire) {
    try {
      await clientApi.updatePerson(p.id, { name: editName, login: editLogin });
      setEditing(null);
      setMsg({ ok: true, text: "Saved." });
      await load();
    } catch (err) {
      fail(err);
    }
  }

  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setMsg({ ok: false, text: "Copy is blocked in this browser. Select the password and copy it by hand." });
    }
  }

  const btn =
    "rounded-lg border border-[var(--line)] px-3 py-1.5 text-sm outline-none hover:bg-[var(--surface)] focus-visible:ring-2 focus-visible:ring-[var(--accent)]";
  const input =
    "w-full rounded-lg border border-stone-700 bg-stone-900 px-3 py-2.5 text-[15px] outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]";

  return (
    <div className="mx-auto min-h-dvh max-w-md px-5 pb-10 pt-10 md:max-w-2xl md:px-10 md:pt-14">
      <h1 className="text-[26px] font-semibold tracking-tight">People</h1>
      <p className="mt-1 text-sm text-[var(--muted)]">Add your wife and kids here. Each person gets their own sign-in.</p>

      {state === "loading" ? <p className="mt-8 text-sm text-[var(--muted)]">Loading…</p> : null}
      {state === "denied" ? (
        <p className="mt-8 rounded-xl border border-[var(--line)] p-4 text-[15px]">
          Only an admin can add or remove people. Ask the admin of your household.
        </p>
      ) : null}

      {state === "ready" ? (
        <>
          {msg ? <p className={`mt-4 text-sm ${msg.ok ? "text-emerald-400" : "text-[var(--ember)]"}`}>{msg.text}</p> : null}

          {secret ? (
            <section
              className="mt-6 rounded-2xl border border-[var(--accent)] bg-[var(--surface)] p-4"
              aria-label="One-time sign-in"
            >
              <p className="text-[15px] font-medium">{secret.kind === "PIN" ? "PIN" : "One-time password"} for {secret.name}</p>
              <p className="mt-1 text-sm text-[var(--muted)]">
                Give it to them now. It won&apos;t be shown again, and they will choose their own{" "}
                {secret.kind === "PIN" ? "PIN" : "password"} the first time they sign in.
              </p>
              <p className="mt-3 text-sm text-[var(--muted)]">Sign in with</p>
              <p className="font-mono text-[15px]">{secret.login}</p>
              <p className="mt-2 text-sm text-[var(--muted)]">{secret.kind === "PIN" ? "PIN" : "Password"}</p>
              <p className="select-all break-all font-mono text-[17px]">{secret.value}</p>
              <div className="mt-3 flex gap-2">
                <button type="button" className={btn} onClick={() => copy(secret.value)}>
                  {copied ? "Copied" : secret.kind === "PIN" ? "Copy PIN" : "Copy password"}
                </button>
                <button type="button" className={btn} onClick={() => setSecret(null)}>
                  Done
                </button>
              </div>
            </section>
          ) : null}

          <ul className="mt-6 divide-y divide-[var(--line)] border-y border-[var(--line)]">
            {people.map((p) => (
              <li key={p.id} className="py-3">
                {editing === p.id ? (
                  <div className="space-y-2">
                    <input className={input} value={editName} onChange={(e) => setEditName(e.target.value)} aria-label="Name" />
                    <input
                      className={input}
                      value={editLogin}
                      onChange={(e) => setEditLogin(e.target.value)}
                      aria-label="Sign-in name"
                      autoCapitalize="none"
                      spellCheck={false}
                    />
                    <div className="flex gap-2">
                      <button type="button" className={btn} onClick={() => saveEdit(p)}>
                        Save
                      </button>
                      <button type="button" className={btn} onClick={() => setEditing(null)}>
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="flex items-baseline justify-between gap-3">
                      <span className="text-[15px] font-medium">
                        {p.name}
                        {p.id === me ? <span className="ml-2 text-xs text-[var(--muted)]">you</span> : null}
                      </span>
                      <span className={`text-xs ${p.role === "ADMIN" ? "text-[var(--accent)]" : "text-[var(--muted)]"}`}>
                        {ROLE_LABEL[p.role]}
                      </span>
                    </div>
                    <p className="text-sm text-[var(--muted)]">
                      {p.login} · {p.credentialType === "PIN" ? "PIN sign-in" : "Password sign-in"}
                      {p.mustChangePassword ? ` · hasn't chosen a ${p.credentialType === "PIN" ? "PIN" : "password"} yet` : ""}
                    </p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      <button
                        type="button"
                        className={btn}
                        onClick={() => {
                          setEditing(p.id);
                          setEditName(p.name);
                          setEditLogin(p.login);
                        }}
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        className={btn}
                        onClick={() => (p.credentialType === "PIN" ? setResetting(resetting === p.id ? null : p.id) : reset(p))}
                      >
                        {p.credentialType === "PIN" ? "Reset PIN" : "Reset password"}
                      </button>
                      {p.id !== me ? (
                        <select
                          className={`${btn} bg-transparent`}
                          value={p.role}
                          aria-label={`Role for ${p.name}`}
                          onChange={(e) => setPersonRole(p, e.target.value as "ADMIN" | "MEMBER" | "CHILD")}
                        >
                          <option value="ADMIN">Parent (admin)</option>
                          <option value="MEMBER">Family member</option>
                          <option value="CHILD">Child</option>
                        </select>
                      ) : null}
                      {p.id !== me ? (
                        <button type="button" className={`${btn} text-[var(--ember)]`} onClick={() => remove(p)}>
                          Remove
                        </button>
                      ) : null}
                    </div>
                    {kids.length > 0 && p.role !== "ADMIN" ? (
                      <label className="mt-3 block text-sm text-[var(--muted)]">
                        Chores they see when they sign in
                        <select
                          className={`${input} mt-1`}
                          value={p.childProfileId ?? ""}
                          onChange={(e) => linkChores(p, e.target.value)}
                        >
                          <option value="">None</option>
                          {kids.map((k) => (
                            <option key={k.id} value={k.id}>
                              {k.name}
                            </option>
                          ))}
                        </select>
                      </label>
                    ) : null}
                    {resetting === p.id ? (
                      <div className="mt-3 rounded-xl border border-[var(--line)] p-3">
                        <label className="block text-sm">
                          New PIN for {p.name}
                          <input
                            className={`${input} mt-1`}
                            inputMode="numeric"
                            pattern="[0-9]*"
                            maxLength={8}
                            placeholder="4 to 8 numbers"
                            value={resetPin}
                            onChange={(e) => setResetPin(e.target.value.replace(/\D/g, ""))}
                          />
                        </label>
                        <div className="mt-2 flex flex-wrap gap-2">
                          <button type="button" className={btn} disabled={resetPin.length < 4} onClick={() => reset(p, resetPin)}>
                            Save PIN
                          </button>
                          <button type="button" className={btn} onClick={() => reset(p)}>
                            Make one for me
                          </button>
                          <button type="button" className={btn} onClick={() => setResetting(null)}>
                            Cancel
                          </button>
                        </div>
                      </div>
                    ) : null}
                  </>
                )}
              </li>
            ))}
          </ul>

          <form onSubmit={add} className="mt-8 space-y-3" aria-label="Add a person">
            <h2 className="text-[15px] font-medium">Add a person</h2>
            <label className="block text-sm">
              Name
              <input className={`${input} mt-1`} value={name} onChange={(e) => setName(e.target.value)} required maxLength={60} />
            </label>
            <label className="block text-sm">
              Sign-in name
              <input
                className={`${input} mt-1`}
                value={login}
                onChange={(e) => setLogin(e.target.value)}
                placeholder="sam, or sam@home.local"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                required
              />
              <span className="mt-1 block text-xs text-[var(--muted)]">
                Any short name works. It doesn&apos;t need to be a real email address.
              </span>
            </label>
            <fieldset className="space-y-2">
              <legend className="text-sm">Who are they?</legend>
              {(
                [
                  ["MEMBER", "Family member", "Can sign in and use Slipnote, including settings. Good for a spouse who is not an admin."],
                  ["CHILD", "Child", "Notes, lists, the board, shopping, chores and printing. No settings, printers or people."],
                  ["ADMIN", "Parent (admin)", "Everything, and can also add and remove people and reset sign-ins."],
                ] as const
              ).map(([value, title, hint]) => (
                <label key={value} className="flex items-start gap-2 rounded-xl border border-[var(--line)] p-3 text-sm">
                  <input
                    type="radio"
                    name="who"
                    className="mt-1"
                    checked={role === value}
                    onChange={() => {
                      setRole(value);
                      setCredential(value === "ADMIN" ? "PASSWORD" : "PIN");
                    }}
                  />
                  <span>
                    <span className="block text-[15px] font-medium">{title}</span>
                    <span className="block text-[var(--muted)]">{hint}</span>
                  </span>
                </label>
              ))}
            </fieldset>
            <fieldset className="space-y-2">
              <legend className="text-sm">How do they sign in?</legend>
              <div className="flex gap-2">
                <button
                  type="button"
                  aria-pressed={credential === "PIN"}
                  onClick={() => setCredential("PIN")}
                  className={`flex-1 rounded-xl border py-2.5 text-[15px] outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] ${
                    credential === "PIN" ? "border-[var(--accent)] bg-[var(--surface)] text-[var(--accent)]" : "border-[var(--line)]"
                  }`}
                >
                  PIN (4 to 8 numbers)
                </button>
                <button
                  type="button"
                  aria-pressed={credential === "PASSWORD"}
                  onClick={() => setCredential("PASSWORD")}
                  className={`flex-1 rounded-xl border py-2.5 text-[15px] outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] ${
                    credential === "PASSWORD" ? "border-[var(--accent)] bg-[var(--surface)] text-[var(--accent)]" : "border-[var(--line)]"
                  }`}
                >
                  Password
                </button>
              </div>
              {credential === "PIN" ? (
                <label className="block text-sm">
                  PIN
                  <input
                    className={`${input} mt-1`}
                    inputMode="numeric"
                    pattern="[0-9]*"
                    maxLength={8}
                    placeholder="Leave blank and we'll make one"
                    value={pin}
                    onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))}
                  />
                  <span className="mt-1 block text-xs text-[var(--muted)]">
                    If you type one, they can use it right away. If you leave it blank, they get a made-up PIN and choose
                    their own at first sign-in. Easy ones like 1234 aren&apos;t allowed.
                  </span>
                </label>
              ) : (
                <p className="text-xs text-[var(--muted)]">
                  They get a one-time password and choose their own (12 or more characters) at first sign-in.
                </p>
              )}
            </fieldset>
            <button
              type="submit"
              disabled={!name.trim() || !login.trim()}
              className="glow-accent w-full rounded-xl bg-[var(--accent)] py-3 text-[15px] font-semibold text-[var(--background)] outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] disabled:opacity-40"
            >
              Add person
            </button>
          </form>
        </>
      ) : null}
    </div>
  );
}
