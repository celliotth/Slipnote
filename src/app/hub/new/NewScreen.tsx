"use client";

import { useCallback, useEffect, useState } from "react";
import { PairingScreen } from "@/components/hub/PairingScreen";
import { saveScreen, savedScreen } from "@/lib/hub/saved-screen";

/**
 * Start a screen from any browser (smart TV, Fire TV, tablet). A browser that was connected before
 * goes straight to its screen; a new one shows a code to type into SlipNote.
 */
export function NewScreen() {
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const saved = savedScreen();
    if (saved) {
      window.location.replace(`/hub/${saved}`);
      return;
    }
    // Only show a code once we know this browser has no screen of its own yet.
    const t = setTimeout(() => setReady(true), 0);
    return () => clearTimeout(t);
  }, []);

  const onPaired = useCallback((token: string) => {
    saveScreen(token);
    window.location.replace(`/hub/${token}`);
  }, []);

  if (!ready) {
    return (
      <div className="fixed inset-0 z-[1000] flex items-center justify-center bg-black text-[3vmin] text-stone-400">Starting SlipNote…</div>
    );
  }
  return <PairingScreen onPaired={onPaired} />;
}
