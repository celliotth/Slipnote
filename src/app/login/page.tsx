"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { BRAND } from "@/config/brand";
import { clientApi, setCsrfToken } from "@/lib/client-api";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await clientApi.login(email, password);
      setCsrfToken(res.csrfToken);
      if (res.user.mustChangePassword) {
        router.replace("/login/change-password");
      } else {
        router.replace("/");
      }
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Login failed");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex min-h-dvh flex-col justify-center bg-stone-950 px-5 py-10 text-stone-100">
      <h1 className="text-center text-3xl font-semibold tracking-tight">{BRAND.name}</h1>
      <p className="mt-1 text-center text-sm text-stone-400">{BRAND.tagline}</p>
      <form onSubmit={onSubmit} className="mx-auto mt-10 w-full max-w-sm space-y-4">
        <label className="block text-sm">
          Email or sign-in name
          <input
            type="text"
            inputMode="email"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            autoComplete="username"
            className="mt-1 w-full rounded-lg border border-stone-700 bg-stone-900 px-3 py-3"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
        </label>
        <label className="block text-sm">
          Password or PIN
          <input
            type="password"
            autoComplete="current-password"
            className="mt-1 w-full rounded-lg border border-stone-700 bg-stone-900 px-3 py-3"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
        </label>
        {error ? <p className="text-sm text-rose-400">{error}</p> : null}
        <button
          type="submit"
          disabled={loading}
          className="w-full rounded-xl bg-amber-500 py-3 font-medium text-stone-950 disabled:opacity-60"
        >
          {loading ? "Signing in…" : "Sign in"}
        </button>
      </form>
    </div>
  );
}