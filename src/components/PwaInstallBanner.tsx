"use client";

import { useEffect, useState } from "react";
import { BRAND } from "@/config/brand";

function isStandalone(): boolean {
  if (typeof window === "undefined") return false;
  const nav = window.navigator as Navigator & { standalone?: boolean };
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    nav.standalone === true
  );
}

function detectPlatform(): "ios" | "android" | "other" {
  if (typeof navigator === "undefined") return "other";
  const ua = navigator.userAgent;
  if (/iPad|iPhone|iPod/.test(ua)) return "ios";
  if (/Android/.test(ua)) return "android";
  return "other";
}

const DISMISS_KEY = "slipnote_pwa_banner_dismissed";

export function PwaInstallBanner() {
  const [show, setShow] = useState(false);
  const [platform, setPlatform] = useState<"ios" | "android" | "other">("other");

  useEffect(() => {
    if (isStandalone()) return;
    if (sessionStorage.getItem(DISMISS_KEY)) return;
    const p = detectPlatform();
    if (p === "ios" || p === "android") {
      setPlatform(p);
      setShow(true);
    }
  }, []);

  if (!show) return null;

  const hint =
    platform === "ios" ? (
      <>
        Tap <strong>Share</strong> → <strong>Add to Home Screen</strong> to install {BRAND.name}.
      </>
    ) : (
      <>
        Tap the browser menu → <strong>Install app</strong> or <strong>Add to Home screen</strong>.
      </>
    );

  return (
    <div className="border-b border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-100">
      <div className="flex items-start justify-between gap-3">
        <p>{hint}</p>
        <button
          type="button"
          className="shrink-0 text-amber-300"
          onClick={() => {
            sessionStorage.setItem(DISMISS_KEY, "1");
            setShow(false);
          }}
        >
          ✕
        </button>
      </div>
    </div>
  );
}