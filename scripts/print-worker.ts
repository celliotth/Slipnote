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
import { runScheduledBackup } from "../src/lib/backup/backup";
import { startMdnsAnnouncer } from "../src/lib/mdns";
import { tidyOldCompletedTasks } from "../src/lib/todos/tidy";
import { runPrinterHealthPolls } from "../src/lib/print/printer-health";
import { runTodoEscalations } from "../src/lib/escalation/runner";
import { logEvent, writeWorkerHeartbeat } from "../src/lib/log";
import { appConfig } from "../src/config/app";

process.env.SLIPNOTE_PROCESS_ROLE = "worker";

validateSlipnoteEnv();

const INTERVAL_MS = Number(process.env.SLIPNOTE_WORKER_INTERVAL_MS ?? "3000");
const CALENDAR_SYNC_MS = Number(process.env.SLIPNOTE_CALENDAR_SYNC_INTERVAL_MS ?? "900000");
const PRINTER_HEALTH_MS = Number(process.env.SLIPNOTE_PRINTER_HEALTH_INTERVAL_MS ?? "120000");
let lastCalendarSync = 0;
let lastPrinterHealth = 0;
let lastTidy = 0;
let lastBackupCheck = 0;

async function tick() {
  writeWorkerHeartbeat(appConfig.printDevMode);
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
    const escalations = await runTodoEscalations();
    if (escalations > 0) console.log(`[print-worker] fired ${escalations} todo escalation(s)`);
    if (Date.now() - lastPrinterHealth >= PRINTER_HEALTH_MS) {
      lastPrinterHealth = Date.now();
      const nHealth = await runPrinterHealthPolls();
      if (nHealth > 0) console.log(`[print-worker] polled ${nHealth} printer(s)`);
    }
    if (Date.now() - lastBackupCheck >= 300_000) {
      lastBackupCheck = Date.now();
      if (await runScheduledBackup()) console.log("[print-worker] backed up the database");
    }
    if (Date.now() - lastTidy >= 3_600_000) {
      lastTidy = Date.now();
      const gone = await tidyOldCompletedTasks();
      if (gone > 0) console.log(`[print-worker] tidied ${gone} old finished task(s)`);
    }
    const n = await runDuePrintJobs();
    if (n > 0) console.log(`[print-worker] processed ${n} job(s)`);
  } catch (err) {
    logEvent("error", "worker", "A worker cycle failed", err instanceof Error ? err.message : String(err));
  }
}

async function main() {
  logEvent(
    "info",
    "worker",
    "Print worker started",
    appConfig.printDevMode === "disabled" ? "sending to real printers" : `TEST MODE: ${appConfig.printDevMode}`,
  );
  startMdnsAnnouncer();
  try {
    const nCal = await syncAllCalendarSources();
    if (nCal > 0) console.log(`[print-worker] initial sync: ${nCal} calendar source(s)`);
  } catch {
    /* avoid logging secrets */
  }
  await tick();
  setInterval(tick, INTERVAL_MS);
}

main().catch((err) => {
  console.error("[print-worker] fatal", err);
  process.exit(1);
});
