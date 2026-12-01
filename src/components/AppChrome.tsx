"use client";

import { Suspense } from "react";
import { PwaInstallBanner } from "./PwaInstallBanner";
import { PwaPushAndPresence } from "./PwaPushAndPresence";
import { HouseholdTheme } from "./HouseholdTheme";
import { SetupGate } from "./SetupGate";
import { BottomNav } from "./BottomNav";

export function AppChrome({ children }: { children: React.ReactNode }) {
  return (
    <>
      <HouseholdTheme />
      <Suspense fallback={null}>
        <SetupGate />
      </Suspense>
      <PwaInstallBanner />
      <PwaPushAndPresence />
      <div className="app-pad">{children}</div>
      <Suspense fallback={null}>
        <BottomNav />
      </Suspense>
    </>
  );
}
