export function emailAllowed(allowlist: string, from: string): boolean {
  const normalized = from.toLowerCase().trim();
  const entries = allowlist
    .split(/[,;\s]+/)
    .map((e) => e.toLowerCase().trim())
    .filter(Boolean);
  if (entries.length === 0) return false;
  return entries.some((e) => normalized === e || normalized.endsWith(`<${e}>`) || normalized.includes(e));
}