"use client";

import { Suspense } from "react";
import { PwaInstallBanner } from "./PwaInstallBanner";
import { PwaPushAndPresence } from "./PwaPushAndPresence";
import { HouseholdTheme } from "./HouseholdTheme";
import { SetupGate } from "./SetupGate";

export function AppChrome({ children }: { children: React.ReactNode }) {
  return (
    <>
      <HouseholdTheme />
      <Suspense fallback={null}>
        <SetupGate />
      </Suspense>
      <PwaInstallBanner />
      <PwaPushAndPresence />
      {children}
    </>
  );
}