"use client";

import { useEffect } from "react";
import { clientApi } from "@/lib/client-api";

export type SlipTheme = "warm" | "slate" | "forest";

export function HouseholdTheme() {
  useEffect(() => {
    clientApi
      .householdSettings()
      .then((h) => {
        const theme = (h.household.theme ?? "warm") as SlipTheme;
        document.documentElement.dataset.theme = theme;
      })
      .catch(() => {
        document.documentElement.dataset.theme = "warm";
      });
  }, []);

  return null;
}