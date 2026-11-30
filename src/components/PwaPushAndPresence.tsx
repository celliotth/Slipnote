"use client";

import { useEffect } from "react";
import { clientApi, setCsrfToken } from "@/lib/client-api";

function urlBase64ToUint8Array(base64: string) {
  const padding = "=".repeat((4 - (base64.length % 4)) % 4);
  const b64 = (base64 + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(b64);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; ++i) out[i] = raw.charCodeAt(i);
  return out;
}

export function PwaPushAndPresence() {
  useEffect(() => {
    let interval: ReturnType<typeof setInterval> | undefined;

    async function init() {
      const me = await clientApi.me().catch(() => null);
      if (!me?.csrfToken) return;
      setCsrfToken(me.csrfToken);

      await clientApi.presenceHeartbeat().catch(() => undefined);
      interval = setInterval(() => {
        clientApi.presenceHeartbeat().catch(() => undefined);
      }, 5 * 60_000);

      if (!("serviceWorker" in navigator) || !("PushManager" in window)) return;
      const { enabled, publicKey } = await clientApi.pushVapidKey().catch(() => ({
        enabled: false,
        publicKey: "",
      }));
      if (!enabled || !publicKey) return;

      const reg = await navigator.serviceWorker.register("/sw.js");
      const existing = await reg.pushManager.getSubscription();
      if (existing) return;

      const permission = await Notification.requestPermission();
      if (permission !== "granted") return;

      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(publicKey),
      });
      const json = sub.toJSON();
      await clientApi.pushSubscribe({
        endpoint: sub.endpoint,
        keys: { p256dh: json.keys?.p256dh ?? "", auth: json.keys?.auth ?? "" },
      });
    }

    init().catch(() => undefined);
    return () => {
      if (interval) clearInterval(interval);
    };
  }, []);

  return null;
}