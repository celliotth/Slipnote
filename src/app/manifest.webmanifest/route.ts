import { NextResponse } from "next/server";
import { BRAND } from "@slipnote/config";
import { getPublicAppUrl } from "@/lib/public-url";

export function GET() {
  const base = getPublicAppUrl();
  const manifest = {
    name: BRAND.name,
    short_name: BRAND.name,
    description: BRAND.tagline,
    start_url: base ? `${base}/` : "/",
    scope: base ? `${base}/` : "/",
    display: "standalone",
    background_color: "#0c0906",
    theme_color: "#0c0906",
    icons: [
      {
        src: base ? `${base}/icons/icon-192.svg` : "/icons/icon-192.svg",
        sizes: "192x192",
        type: "image/svg+xml",
        purpose: "any maskable",
      },
      {
        src: base ? `${base}/icons/icon-512.svg` : "/icons/icon-512.svg",
        sizes: "512x512",
        type: "image/svg+xml",
        purpose: "any maskable",
      },
    ],
  };
  return NextResponse.json(manifest, {
    headers: { "Content-Type": "application/manifest+json" },
  });
}