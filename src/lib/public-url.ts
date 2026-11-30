/** Canonical app URL for PWA / share links (tunnel or LAN). */
export function getPublicAppUrl(): string | null {
  const raw = process.env.SLIPNOTE_PUBLIC_URL?.trim();
  if (!raw) return null;
  return raw.replace(/\/$/, "");
}