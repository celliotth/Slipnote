"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";
import { clientApi } from "@/lib/client-api";

const ALLOW = ["/login", "/login/change-password", "/setup", "/demo", "/manifest.webmanifest", "/reveal"];

export function SetupGate() {
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    if (!pathname || ALLOW.some((p) => pathname === p || pathname.startsWith(`${p}/`))) return;

    clientApi
      .me()
      .then(() => clientApi.householdSettings())
      .then((h) => {
        if (!h.household.setupCompleted) router.replace("/setup");
      })
      .catch(() => undefined);
  }, [pathname, router]);

  return null;
}