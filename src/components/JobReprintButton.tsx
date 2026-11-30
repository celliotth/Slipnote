"use client";

import { useState } from "react";
import { clientApi } from "@/lib/client-api";

export function JobReprintButton({
  jobId,
  onDone,
}: {
  jobId: string;
  onDone?: () => void;
}) {
  const [busy, setBusy] = useState(false);

  return (
    <button
      type="button"
      disabled={busy}
      className="rounded-lg border border-stone-700 px-2 py-1 text-xs text-amber-400"
      onClick={async () => {
        setBusy(true);
        try {
          await clientApi.reprintJob(jobId);
          onDone?.();
        } finally {
          setBusy(false);
        }
      }}
    >
      {busy ? "…" : "Reprint"}
    </button>
  );
}