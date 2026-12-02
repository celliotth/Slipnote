"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { clientApi, setCsrfToken } from "@/lib/client-api";

export default function ChangePasswordPage() {
  const router = useRouter();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [isPin, setIsPin] = useState(false);

  useEffect(() => {
    clientApi
      .me()
      .then((me) => setIsPin(me.user.credentialType === "PIN"))
      .catch(() => undefined);
  }, []);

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
      <h1 className="text-center text-2xl font-semibold">{isPin ? "Choose your own PIN" : "Choose a new password"}</h1>
      <p className="mt-2 text-center text-sm text-stone-400">
        {isPin ? "Pick 4 to 8 numbers you will remember." : "Required before you can use Slipnote over the internet."}
      </p>
      <form onSubmit={onSubmit} className="mx-auto mt-8 w-full max-w-sm space-y-4">
        <input
          type="password"
          inputMode={isPin ? "numeric" : "text"}
          className="w-full rounded-lg border border-stone-700 bg-stone-900 px-3 py-3"
          placeholder={isPin ? "Current PIN" : "Current password"}
          value={current}
          onChange={(e) => setCurrent(e.target.value)}
          required
        />
        <input
          type="password"
          inputMode={isPin ? "numeric" : "text"}
          className="w-full rounded-lg border border-stone-700 bg-stone-900 px-3 py-3"
          placeholder={isPin ? "New PIN (4 to 8 numbers)" : "New password (12+ chars)"}
          minLength={isPin ? 4 : 12}
          maxLength={isPin ? 8 : 128}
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
          {isPin ? "Save PIN" : "Save password"}
        </button>
      </form>
    </div>
  );
}