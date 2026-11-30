"use client";

import { PwaInstallBanner } from "./PwaInstallBanner";

export function AppChrome({ children }: { children: React.ReactNode }) {
  return (
    <>
      <PwaInstallBanner />
      {children}
    </>
  );
}