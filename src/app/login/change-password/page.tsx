"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { clientApi, setCsrfToken } from "@/lib/client-api";

export default function ChangePasswordPage() {
  const router = useRouter();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const me = await clientApi.me();
      if (me.csrfToken) setCsrfToken(me.csrfToken);
      await clientApi.changePassword(current, next);
      router.replace("/");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not change password");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex min-h-dvh flex-col justify-center bg-stone-950 px-5 py-10 text-stone-100">
      <h1 className="text-center text-2xl font-semibold">Choose a new password</h1>
      <p className="mt-2 text-center text-sm text-stone-400">
        Required before you can use Slipnote over the internet.
      </p>
      <form onSubmit={onSubmit} className="mx-auto mt-8 w-full max-w-sm space-y-4">
        <input
          type="password"
          className="w-full rounded-lg border border-stone-700 bg-stone-900 px-3 py-3"
          placeholder="Current password"
          value={current}
          onChange={(e) => setCurrent(e.target.value)}
          required
        />
        <input
          type="password"
          className="w-full rounded-lg border border-stone-700 bg-stone-900 px-3 py-3"
          placeholder="New password (12+ chars)"
          minLength={12}
          value={next}
          onChange={(e) => setNext(e.target.value)}
          required
        />
        {error ? <p className="text-sm text-rose-400">{error}</p> : null}
        <button
          type="submit"
          disabled={loading}
          className="w-full rounded-xl bg-amber-500 py-3 font-medium text-stone-950"
        >
          Save password
        </button>
      </form>
    </div>
  );
}