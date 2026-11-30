/**
 * Standalone print queue worker — same entrypoint for Docker, desktop tray, and Pi.
 * Run: npm run worker:print
 */
import { validateSlipnoteEnv } from "../src/lib/env/validate";
import { applyRecurringResets } from "../src/lib/todos/apply-recurrence";
import { runDuePrintJobs } from "../src/lib/print/service";
import { runScheduledDailyPrints } from "../src/lib/print/daily-scheduler";

validateSlipnoteEnv();

const INTERVAL_MS = Number(process.env.SLIPNOTE_WORKER_INTERVAL_MS ?? "3000");

async function tick() {
  try {
    await applyRecurringResets();
    const daily = await runScheduledDailyPrints();
    if (daily > 0) console.log(`[print-worker] queued ${daily} daily slip(s)`);
    const n = await runDuePrintJobs();
    if (n > 0) console.log(`[print-worker] processed ${n} job(s)`);
  } catch (err) {
    console.error("[print-worker]", err);
  }
}

console.log("[print-worker] started");
await tick();
setInterval(tick, INTERVAL_MS);