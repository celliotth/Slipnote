"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { clientApi, setCsrfToken, type PrintJobWire } from "@/lib/client-api";
import { JobReprintButton } from "@/components/JobReprintButton";

export default function SlipsPage() {
  const [jobs, setJobs] = useState<PrintJobWire[]>([]);

  async function refresh() {
    const { jobs: j } = await clientApi.printJobs();
    setJobs(j);
  }

  useEffect(() => {
    clientApi
      .me()
      .then((me) => {
        if (me.csrfToken) setCsrfToken(me.csrfToken);
        return refresh();
      })
      .catch(() => {
        window.location.href = "/login";
      });
  }, []);

  return (
    <div className="min-h-dvh bg-stone-950 px-4 py-5 pb-20 text-stone-100">
      <Link href="/" className="text-sm text-amber-400">
        ← Home
      </Link>
      <h1 className="mt-2 text-lg font-semibold">Recent slips</h1>
      <p className="text-xs text-stone-500">Reprint any past job from your household queue.</p>
      <ul className="mt-6 space-y-2">
        {jobs.map((j) => (
          <li
            key={j.id}
            className="flex items-center justify-between gap-2 rounded-xl border border-stone-800 bg-stone-900/50 px-3 py-3 text-sm"
          >
            <div className="min-w-0">
              <p className="truncate font-medium">{j.label}</p>
              <p className="text-xs text-stone-500">
                {j.status}
                {j.createdAt
                  ? ` · ${new Date(j.createdAt).toLocaleString(undefined, {
                      dateStyle: "short",
                      timeStyle: "short",
                    })}`
                  : ""}
              </p>
              {j.error ? <p className="text-xs text-rose-400">{j.error}</p> : null}
            </div>
            {j.reprintable !== false ? (
              <JobReprintButton jobId={j.id} onDone={() => refresh().catch(() => undefined)} />
            ) : (
              <span className="text-xs text-stone-600">Purged</span>
            )}
          </li>
        ))}
      </ul>
      {jobs.length === 0 ? (
        <p className="mt-10 text-center text-stone-500">No print jobs yet.</p>
      ) : null}
    </div>
  );
}