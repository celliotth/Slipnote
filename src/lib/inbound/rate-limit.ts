const hits = new Map<string, { count: number; resetAt: number }>();

export function inboundRateLimited(key: string, max = 20, windowMs = 60_000): boolean {
  const now = Date.now();
  const row = hits.get(key);
  if (!row || now > row.resetAt) {
    hits.set(key, { count: 1, resetAt: now + windowMs });
    return false;
  }
  row.count++;
  return row.count > max;
}