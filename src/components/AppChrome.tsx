"use client";

import { PwaInstallBanner } from "./PwaInstallBanner";
import { PwaPushAndPresence } from "./PwaPushAndPresence";

export function AppChrome({ children }: { children: React.ReactNode }) {
  return (
    <>
      <PwaInstallBanner />
      <PwaPushAndPresence />
      {children}
    </>
  );
}