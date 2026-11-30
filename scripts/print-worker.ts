/**
 * Standalone print queue worker — same entrypoint for Docker, desktop tray, and Pi.
 * Run: npm run worker:print
 */
import { validateSlipnoteEnv } from "../src/lib/env/validate";
import { applyRecurringResets } from "../src/lib/todos/apply-recurrence";
import { runDuePrintJobs } from "../src/lib/print/service";
import { runScheduledDailyPrints } from "../src/lib/print/daily-scheduler";
import { runScheduledNotes } from "../src/lib/schedule/runner";
import { syncAllCalendarSources } from "../src/lib/calendar/sync";

validateSlipnoteEnv();

const INTERVAL_MS = Number(process.env.SLIPNOTE_WORKER_INTERVAL_MS ?? "3000");
const CALENDAR_SYNC_MS = Number(process.env.SLIPNOTE_CALENDAR_SYNC_INTERVAL_MS ?? "900000");
let lastCalendarSync = 0;

async function tick() {
  try {
    await applyRecurringResets();
    if (Date.now() - lastCalendarSync >= CALENDAR_SYNC_MS) {
      lastCalendarSync = Date.now();
      const nCal = await syncAllCalendarSources();
      if (nCal > 0) console.log(`[print-worker] synced ${nCal} calendar source(s)`);
    }
    const daily = await runScheduledDailyPrints();
    if (daily > 0) console.log(`[print-worker] queued ${daily} daily slip(s)`);
    const scheduled = await runScheduledNotes();
    if (scheduled > 0) console.log(`[print-worker] fired ${scheduled} scheduled note(s)`);
    const n = await runDuePrintJobs();
    if (n > 0) console.log(`[print-worker] processed ${n} job(s)`);
  } catch (err) {
    console.error("[print-worker]", err);
  }
}

console.log("[print-worker] started");
try {
  const nCal = await syncAllCalendarSources();
  if (nCal > 0) console.log(`[print-worker] initial sync: ${nCal} calendar source(s)`);
} catch {
  /* avoid logging secrets */
}
await tick();
setInterval(tick, INTERVAL_MS);