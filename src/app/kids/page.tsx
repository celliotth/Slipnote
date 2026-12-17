"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { clientApi, setCsrfToken } from "@/lib/client-api";
import { WEEKDAYS } from "@/lib/kids/schedule";

type ChildWire = {
  id: string;
  name: string;
  points: number;
  streak: number;
  hasPin: boolean;
  chores: { id: string; title: string; points: number; days: number[]; doneToday: boolean }[];
};

type RewardsWire = Awaited<ReturnType<typeof clientApi.rewards>>;

/** Which load of the page is newest (only one Kids page is open at a time). */
let loadRun = 0;

export default function KidsPage() {
  const [isChild, setIsChild] = useState(false);
  const [children, setChildren] = useState<ChildWire[]>([]);
  const [childName, setChildName] = useState("");
  const [wantPin, setWantPin] = useState(false);
  const [childPin, setChildPin] = useState("");
  const [selectedChild, setSelectedChild] = useState("");
  const [choreTitle, setChoreTitle] = useState("");
  const [choreDays, setChoreDays] = useState<number[]>([1, 2, 3, 4, 5, 6, 7]);
  const [rewards, setRewards] = useState<RewardsWire>({ rewards: [], recent: [] });
  const [rewardTitle, setRewardTitle] = useState("");
  const [rewardCost, setRewardCost] = useState("");
  const [removingChore, setRemovingChore] = useState<string | null>(null);
  const [donePins, setDonePins] = useState<Record<string, string>>({});
  const [pinEditor, setPinEditor] = useState<string | null>(null);
  const [newPin, setNewPin] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const ok = (text: string) => setMsg({ ok: true, text });
  const fail = (e: unknown) => setMsg({ ok: false, text: e instanceof Error ? e.message : String(e) });

  // Each load takes a number: a slow background refresh can't put back older chores or points
  // after a newer load (say, right after a chore was marked done).
  const load = useCallback(async () => {
    const mine = ++loadRun;
    const current = () => mine === loadRun;
    // A failure of a load that a newer one replaced is ignored, so it can't send a page that
    // loaded fine to the sign-in page.
    const settled = async <T,>(p: Promise<T>): Promise<T | null> => {
      try {
        return await p;
      } catch (e) {
        if (current()) throw e;
        return null;
      }
    };
    const me = await settled(clientApi.me());
    if (!me || !current()) return;
    if (me.csrfToken) setCsrfToken(me.csrfToken);
    if (me.user.role === "CHILD") {
      setIsChild(true);
      return;
    }
    const both = await settled(Promise.all([clientApi.kidsChildren(), clientApi.rewards()]));
    if (!both || !current()) return;
    const [data, rewardList] = both;
    setChildren(data.children);
    setRewards(rewardList);
    setSelectedChild((cur) => cur || data.children[0]?.id || "");
  }, []);

  useEffect(() => {
    load().catch(() => {
      window.location.href = "/login";
    });
  }, [load]);

  // "Done today" ends at the household's midnight: check again every few minutes and whenever the
  // page comes back into view, so a page left open overnight offers today's chores again.
  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === "visible") load().catch(() => undefined);
    };
    const timer = window.setInterval(refresh, 5 * 60_000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [load]);

  async function addChild() {
    if (!childName.trim()) return;
    await clientApi.createChild({ name: childName.trim(), ...(wantPin && childPin ? { pin: childPin } : {}) });
    setChildName("");
    setChildPin("");
    setWantPin(false);
    ok("Child added");
    await load();
  }

  async function addChore() {
    if (!selectedChild || !choreTitle.trim()) return;
    await clientApi.createChore({ childId: selectedChild, title: choreTitle.trim(), days: choreDays });
    setChoreTitle("");
    setChoreDays([1, 2, 3, 4, 5, 6, 7]);
    ok("Chore assigned");
    await load();
  }

  async function toggleChoreDay(choreId: string, days: number[], day: number) {
    const next = days.includes(day) ? days.filter((d) => d !== day) : [...days, day];
    if (next.length === 0) return;
    await clientApi.updateChore(choreId, { days: next });
    await load();
  }

  async function removeChore(choreId: string, title: string) {
    await clientApi.deleteChore(choreId);
    setRemovingChore(null);
    ok(`Removed ${title}. Points already earned are kept.`);
    await load();
  }

  async function addReward() {
    const cost = Number(rewardCost);
    if (!rewardTitle.trim() || !Number.isInteger(cost) || cost < 1) return;
    await clientApi.createReward({ title: rewardTitle.trim(), cost });
    setRewardTitle("");
    setRewardCost("");
    ok("Reward added");
    await load();
  }

  async function redeem(rewardId: string, child: ChildWire, title: string) {
    await clientApi.redeemReward(rewardId, child.id);
    ok(`${child.name} spent points on ${title}.`);
    await load();
  }

  const dayChips = (days: number[], onToggle: (d: number) => void) => (
    <span className="flex flex-wrap gap-1" role="group" aria-label="Days">
      {WEEKDAYS.map((d) => (
        <button
          key={d.n}
          type="button"
          aria-pressed={days.includes(d.n)}
          onClick={() => onToggle(d.n)}
          className={`rounded-md border px-2 py-1 text-xs outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] ${
            days.includes(d.n) ? "border-[var(--accent)] bg-[var(--surface)] text-[var(--accent)]" : "border-[var(--line)] text-[var(--muted)]"
          }`}
        >
          {d.short}
        </button>
      ))}
    </span>
  );

  async function savePin(child: ChildWire, pin: string | null) {
    await clientApi.setChildPin(child.id, pin);
    setPinEditor(null);
    setNewPin("");
    ok(pin ? `${child.name}'s check-off PIN is set.` : `${child.name}'s check-off PIN is off.`);
    await load();
  }

  const input =
    "w-full rounded-lg border border-stone-700 bg-stone-900 px-3 py-2.5 text-[15px] outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]";
  const btn =
    "rounded-lg border border-[var(--line)] px-3 py-1.5 text-sm outline-none hover:bg-[var(--surface)] focus-visible:ring-2 focus-visible:ring-[var(--accent)]";

  if (isChild) {
    return (
      <div className="mx-auto min-h-dvh max-w-md px-5 pt-10">
        <h1 className="text-[26px] font-semibold tracking-tight">Chores</h1>
        <p className="mt-4 rounded-xl border border-[var(--line)] p-4 text-[15px]">
          Your chores are on the{" "}
          <Link href="/" className="text-[var(--accent)] underline">
            Home screen
          </Link>
          . Tap a chore to tick it off.
        </p>
      </div>
    );
  }

  return (
    <div className="mx-auto min-h-dvh max-w-md px-5 pb-10 pt-10 md:max-w-2xl md:px-10 md:pt-14">
      <h1 className="text-[26px] font-semibold tracking-tight">Kids and chores</h1>
      <p className="mt-1 text-sm text-[var(--muted)]">
        Add each child, give them chores, and print their chore slip. A child who signs in with their own account sees
        their chores on the Home screen.
      </p>
      {msg ? <p className={`mt-3 text-sm ${msg.ok ? "text-emerald-400" : "text-[var(--ember)]"}`}>{msg.text}</p> : null}

      <section className="mt-6 space-y-3 rounded-2xl border border-[var(--line)] p-4" aria-label="Add a child">
        <h2 className="text-[15px] font-medium">Add a child</h2>
        <input className={input} placeholder="Name" value={childName} onChange={(e) => setChildName(e.target.value)} />
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" className="mt-1" checked={wantPin} onChange={(e) => setWantPin(e.target.checked)} />
          <span>
            Ask for a PIN when someone else ticks off their chores
            <span className="block text-[var(--muted)]">Off unless you need it. You can change or turn it off later.</span>
          </span>
        </label>
        {wantPin ? (
          <input
            className={input}
            inputMode="numeric"
            pattern="[0-9]*"
            maxLength={8}
            placeholder="PIN, 4 to 8 numbers"
            value={childPin}
            onChange={(e) => setChildPin(e.target.value.replace(/\D/g, ""))}
          />
        ) : null}
        <button
          type="button"
          disabled={!childName.trim() || (wantPin && childPin.length < 4)}
          className="glow-accent w-full rounded-xl bg-[var(--accent)] py-2.5 text-[15px] font-semibold text-[var(--background)] disabled:opacity-40"
          onClick={() => addChild().catch(fail)}
        >
          Save child
        </button>
      </section>

      {children.length > 0 ? (
        <section className="mt-6 space-y-3 rounded-2xl border border-[var(--line)] p-4" aria-label="Assign a chore">
          <h2 className="text-[15px] font-medium">Give a chore</h2>
          <select className={input} value={selectedChild} onChange={(e) => setSelectedChild(e.target.value)}>
            {children.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <input className={input} placeholder="Chore, like Make your bed" value={choreTitle} onChange={(e) => setChoreTitle(e.target.value)} />
          <div>
            <p className="mb-1 text-xs text-[var(--muted)]">Which days</p>
            {dayChips(choreDays, (d) => setChoreDays((cur) => (cur.includes(d) ? (cur.length > 1 ? cur.filter((x) => x !== d) : cur) : [...cur, d])))}
          </div>
          <button type="button" className={`${btn} w-full py-2.5`} onClick={() => addChore().catch(fail)}>
            Add chore
          </button>
        </section>
      ) : null}

      <section className="mt-6 space-y-3 rounded-2xl border border-[var(--line)] p-4" aria-label="Rewards">
        <h2 className="text-[15px] font-medium">Rewards</h2>
        <p className="text-sm text-[var(--muted)]">Kids earn points for chores. Add things they can spend points on, then tap a name to redeem.</p>
        {rewards.rewards.length === 0 ? <p className="text-sm text-[var(--muted)]">No rewards yet.</p> : null}
        <ul className="divide-y divide-[var(--line)]">
          {rewards.rewards.map((r) => (
            <li key={r.id} className="py-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[15px]">
                  {r.title} <span className="text-[var(--accent)]">{r.cost} pts</span>
                </span>
                <button type="button" className="text-xs text-[var(--muted)]" onClick={() => clientApi.deleteReward(r.id).then(load).catch(fail)}>
                  Remove
                </button>
              </div>
              <div className="mt-1.5 flex flex-wrap gap-2">
                {children.map((c) => (
                  <button key={c.id} type="button" disabled={c.points < r.cost} className={`${btn} disabled:opacity-40`} onClick={() => redeem(r.id, c, r.title).catch(fail)}>
                    {c.name} spends {r.cost}
                  </button>
                ))}
              </div>
            </li>
          ))}
        </ul>
        <div className="flex gap-2">
          <input className={input} placeholder="Reward, like Movie night" value={rewardTitle} onChange={(e) => setRewardTitle(e.target.value)} />
          <input className={`${input} w-24`} inputMode="numeric" placeholder="Points" value={rewardCost} onChange={(e) => setRewardCost(e.target.value.replace(/\D/g, ""))} />
        </div>
        <button type="button" className={`${btn} w-full py-2.5`} onClick={() => addReward().catch(fail)}>
          Add reward
        </button>
        {rewards.recent.length > 0 ? (
          <p className="text-xs text-[var(--muted)]">
            Recently: {rewards.recent.slice(0, 3).map((r) => `${r.childName} got ${r.title}`).join(" · ")}
          </p>
        ) : null}
      </section>

      {children.map((child) => (
        <section key={child.id} className="mt-6 rounded-2xl border border-[var(--line)] p-4" aria-label={child.name}>
          <div className="flex items-baseline justify-between gap-3">
            <h2 className="text-[17px] font-semibold">{child.name}</h2>
            <span className="text-sm text-[var(--muted)]">
              {child.points} points{child.streak > 0 ? ` · ${child.streak} day streak` : ""}
            </span>
          </div>
          <button
            type="button"
            className={`${btn} mt-3`}
            onClick={() => clientApi.printChildChores(child.id).then(() => ok("Chore slip queued")).catch(fail)}
          >
            Print chore slip
          </button>

          {child.chores.length === 0 ? (
            <p className="mt-3 text-sm text-[var(--muted)]">No chores yet.</p>
          ) : (
            <ul className="mt-3 divide-y divide-[var(--line)]">
              {child.chores.map((ch) => (
                <li key={ch.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                  <span className="text-[15px]">
                    <span className={ch.doneToday ? "text-[var(--muted)] line-through" : ""}>{ch.title}</span>{" "}
                    <span className="text-[var(--accent)]">+{ch.points}</span>
                    <span className="mt-1.5 block">{dayChips(ch.days, (d) => toggleChoreDay(ch.id, ch.days, d).catch(fail))}</span>
                  </span>
                  {removingChore === ch.id ? (
                    <span className="flex items-center gap-2" role="group" aria-label={`Remove ${ch.title}?`}>
                      <span className="text-sm text-[var(--muted)]">Remove this chore?</span>
                      <button
                        type="button"
                        className={`${btn} text-red-300`}
                        onClick={() => removeChore(ch.id, ch.title).catch(fail)}
                      >
                        Yes, remove
                      </button>
                      <button type="button" className={btn} onClick={() => setRemovingChore(null)}>
                        Cancel
                      </button>
                    </span>
                  ) : (
                    <span className="flex items-center gap-2">
                      {ch.doneToday ? (
                        <span className="text-sm font-medium text-[var(--accent)]">
                          ✓ Done today
                        </span>
                      ) : (
                        <>
                          {child.hasPin ? (
                            <input
                              className="w-24 rounded-lg border border-stone-700 bg-stone-900 px-2 py-1.5 text-sm"
                              inputMode="numeric"
                              pattern="[0-9]*"
                              maxLength={8}
                              placeholder="PIN"
                              aria-label={`${child.name}'s PIN`}
                              value={donePins[child.id] ?? ""}
                              onChange={(e) => setDonePins({ ...donePins, [child.id]: e.target.value.replace(/\D/g, "") })}
                            />
                          ) : null}
                          <button
                            type="button"
                            className={btn}
                            onClick={() =>
                              clientApi
                                .completeChore(ch.id, child.hasPin ? donePins[child.id] : undefined)
                                .then(() => {
                                  ok("Chore done");
                                  return load();
                                })
                                .catch(fail)
                            }
                          >
                            Done
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        className="rounded-md px-1.5 py-1 text-xs text-[var(--muted)] outline-none hover:text-red-300 focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
                        aria-label={`Remove ${ch.title}`}
                        onClick={() => setRemovingChore(ch.id)}
                      >
                        Remove
                      </button>
                    </span>
                  )}
                </li>
              ))}
            </ul>
          )}

          <div className="mt-4 border-t border-[var(--line)] pt-3">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-[15px] font-medium">Check-off PIN</p>
                <p className="text-sm text-[var(--muted)]">
                  {child.hasPin ? "On. Needed when someone else ticks off their chores." : "Off. Chores can be ticked off without a PIN."}
                </p>
              </div>
              {pinEditor !== child.id ? (
                <div className="flex shrink-0 gap-2">
                  <button
                    type="button"
                    className={btn}
                    onClick={() => {
                      setPinEditor(child.id);
                      setNewPin("");
                    }}
                  >
                    {child.hasPin ? "Change PIN" : "Turn on"}
                  </button>
                  {child.hasPin ? (
                    <button type="button" className={btn} onClick={() => savePin(child, null).catch(fail)}>
                      Turn off
                    </button>
                  ) : null}
                </div>
              ) : null}
            </div>
            {pinEditor === child.id ? (
              <div className="mt-3 space-y-2">
                <input
                  className={input}
                  inputMode="numeric"
                  pattern="[0-9]*"
                  maxLength={8}
                  autoFocus
                  placeholder="New PIN, 4 to 8 numbers"
                  value={newPin}
                  onChange={(e) => setNewPin(e.target.value.replace(/\D/g, ""))}
                />
                <div className="flex gap-2">
                  <button type="button" className={btn} disabled={newPin.length < 4} onClick={() => savePin(child, newPin).catch(fail)}>
                    Save PIN
                  </button>
                  <button type="button" className={btn} onClick={() => setPinEditor(null)}>
                    Cancel
                  </button>
                </div>
                <p className="text-xs text-[var(--muted)]">
                  Forgot the old one? Just set a new PIN here. You don&apos;t need the old PIN.
                </p>
              </div>
            ) : null}
          </div>
        </section>
      ))}
    </div>
  );
}
