"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

type RevealPayload = {
  title?: string | null;
  body: string;
  voiceTranscript?: string | null;
  photoBase64?: string | null;
};

export function RevealClient({ token }: { token: string }) {
  const router = useRouter();
  const [state, setState] = useState<"loading" | "reveal" | "error">("loading");
  const [error, setError] = useState<string | null>(null);
  const [unlockAt, setUnlockAt] = useState<string | null>(null);
  const [payload, setPayload] = useState<RevealPayload | null>(null);
  const [senderName, setSenderName] = useState("");
  const [revealed, setRevealed] = useState(false);

  useEffect(() => {
    if (!token) return;
    fetch(`/api/reveal/${encodeURIComponent(token)}`, { credentials: "include" })
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) {
          if (res.status === 401 && data.error === "recipient_required") {
            router.replace(`/login?next=${encodeURIComponent(`/reveal/${token}`)}`);
            return;
          }
          setError(data.error ?? "Could not open");
          setUnlockAt(data.unlockAt ?? null);
          setState("error");
          return;
        }
        setPayload(data.payload);
        setSenderName(data.senderName ?? "");
        setState("reveal");
        requestAnimationFrame(() => setRevealed(true));
      })
      .catch(() => {
        setError("Network error");
        setState("error");
      });
  }, [token, router]);

  return (
    <div className="min-h-dvh bg-[var(--background)] px-4 py-8 text-[var(--foreground)]">
      {state === "loading" ? (
        <p className="text-center text-stone-400">Opening…</p>
      ) : null}
      {state === "error" ? (
        <div className="mx-auto max-w-md text-center">
          <h1 className="text-lg font-semibold">Not yet</h1>
          <p className="mt-2 text-sm text-stone-400">{error}</p>
          {unlockAt ? (
            <p className="mt-2 text-xs text-amber-400">
              Unlocks {new Date(unlockAt).toLocaleString()}
            </p>
          ) : null}
          <Link href="/login" className="mt-6 inline-block text-sm text-amber-400">
            Sign in
          </Link>
        </div>
      ) : null}
      {state === "reveal" && payload ? (
        <article
          className={`mx-auto max-w-md transition-all duration-700 ${
            revealed ? "scale-100 opacity-100" : "scale-95 opacity-0"
          }`}
        >
          <p className="text-center text-xs uppercase tracking-widest text-amber-400">For you</p>
          {payload.title ? (
            <h1 className="mt-2 text-center text-2xl font-semibold">{payload.title}</h1>
          ) : null}
          <p className="mt-1 text-center text-sm text-stone-500">From {senderName}</p>
          {payload.photoBase64 ? (
            <img
              src={`data:image/jpeg;base64,${payload.photoBase64}`}
              alt=""
              className="mx-auto mt-6 max-h-64 rounded-2xl border border-stone-700"
            />
          ) : null}
          <div className="mt-6 whitespace-pre-wrap rounded-2xl border border-stone-800 bg-stone-900/80 p-4 text-sm leading-relaxed shadow-lg shadow-amber-500/10">
            {payload.body}
          </div>
          {payload.voiceTranscript ? (
            <p className="mt-3 text-xs text-stone-500">Voice: {payload.voiceTranscript}</p>
          ) : null}
        </article>
      ) : null}
    </div>
  );
}