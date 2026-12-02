/**
 * What happens to a slip that fails to print:
 *   1st failure -> try again after 1 minute
 *   2nd failure -> try again after 3 minutes
 *   3rd failure -> put on hold; it waits until someone presses Restart
 * (A held slip is never retried on its own, so a printer that is off all day does not burn paper
 *  or spam the log. Fix the printer, then restart it from Troubleshooting or Settings.)
 */
export const RETRY_DELAYS_MS = [60_000, 180_000] as const;
export const MAX_TRIES = RETRY_DELAYS_MS.length + 1;

export type AfterFailure =
  | { status: "FAILED"; nextAttemptAt: Date; retryInMs: number }
  | { status: "HELD"; nextAttemptAt: null };

/** `triesSoFar` counts the attempt that just failed. */
export function stateAfterFailure(triesSoFar: number, now = new Date()): AfterFailure {
  const delay = RETRY_DELAYS_MS[triesSoFar - 1];
  if (delay === undefined) return { status: "HELD", nextAttemptAt: null };
  return { status: "FAILED", nextAttemptAt: new Date(now.getTime() + delay), retryInMs: delay };
}

export function describeDelay(ms: number): string {
  const min = Math.round(ms / 60_000);
  return min <= 1 ? "1 minute" : `${min} minutes`;
}
