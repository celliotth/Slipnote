/**
 * End-to-end print smoke against a loopback fake printer (:19100).
 * Usage: SLIPNOTE_SESSION_SECRET=… DATABASE_URL=… npm run smoke:e2e
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

process.env.SLIPNOTE_PRINT_PAYLOAD_DIR = path.join(os.tmpdir(), "slipnote-smoke-jobs");

async function main() {
  const { createPrismaClient } = await import("../src/lib/db-client");
  const { createLoopbackCaptureTransport, formatQuickPrintReceipt, formatTodoItemReceipt } =
    await import("@slipnote/print-engine");
  const { enqueueReceipt, runDuePrintJobs } = await import("../src/lib/print/service");
  const { buildTodaySlipForHousehold } = await import("../src/lib/calendar/today-bundle");
  const { sendNoteToPartner } = await import("../src/lib/notes/send-partner");
  const { runScheduledNotes } = await import("../src/lib/schedule/runner");
  const { scheduledNoteDue } = await import("../src/lib/schedule/due");

  const prisma = createPrismaClient();
  const HOUSEHOLD_ID = "seed-household";
  const FAKE_PORT = 19100;

  type StepResult = { step: string; ok: boolean; detail?: string; bytes?: number };
  const results: StepResult[] = [];

  const transport = createLoopbackCaptureTransport("127.0.0.1", FAKE_PORT);
  await transport.listen();

  async function printStep(
    label: string,
    receipt: Awaited<ReturnType<typeof buildTodaySlipForHousehold>>,
  ): Promise<number> {
    await enqueueReceipt(HOUSEHOLD_ID, null, label, receipt);
    const n = await runDuePrintJobs(5);
    if (n < 1) throw new Error("job not processed");
    return transport.getLastPayload()?.length ?? 0;
  }

  const printer = await prisma.printer.findFirst({ where: { householdId: HOUSEHOLD_ID } });
  if (!printer) throw new Error("Run npm run db:seed first");
  await prisma.printer.update({
    where: { id: printer.id },
    data: { host: "127.0.0.1", port: FAKE_PORT, enabled: true },
  });

  const owner = await prisma.user.findFirst({ where: { email: "owner@home.local" } });
  const partner = await prisma.user.findFirst({ where: { email: "partner@home.local" } });
  if (!owner || !partner) throw new Error("Seed users missing");

  try {
    const list = await prisma.todoList.findFirst({ where: { householdId: HOUSEHOLD_ID } });
    const item = await prisma.todoItem.create({
      data: { listId: list!.id, title: "Smoke: buy milk" },
    });
    const todoReceipt = formatTodoItemReceipt({
      subtitle: "Smoke todo",
      columns: printer.columns,
      items: [{ title: item.title, done: false }],
    });
    const b1 = await printStep("todo", todoReceipt);
    results.push({ step: "todo", ok: b1 > 50, bytes: b1 });
  } catch (e) {
    results.push({ step: "todo", ok: false, detail: String(e) });
  }

  try {
    const src = await prisma.calendarSource.create({
      data: {
        userId: owner.id,
        householdId: HOUSEHOLD_ID,
        type: "ICS",
        label: "Smoke ICS",
        visibility: "SHARED",
        secretCiphertext: "fixture",
      },
    });
    const now = new Date();
    await prisma.calendarEventCache.create({
      data: {
        sourceId: src.id,
        externalUid: "smoke-ics-1",
        title: "Smoke test calendar event",
        location: "Kitchen",
        startAt: now,
        endAt: new Date(now.getTime() + 3_600_000),
        allDay: false,
      },
    });
    const todayReceipt = await buildTodaySlipForHousehold(HOUSEHOLD_ID, printer.columns, now);
    const body = todayReceipt.displayLines.join("\n");
    if (!body.includes("Smoke test calendar")) throw new Error("ICS fixture not on slip");
    const b2 = await printStep("today_slip_ics", todayReceipt);
    results.push({ step: "today_slip_ics", ok: b2 > 50, bytes: b2 });
  } catch (e) {
    results.push({ step: "today_slip_ics", ok: false, detail: String(e) });
  }

  try {
    const quick = formatQuickPrintReceipt({
      template: "thinking",
      body: "Smoke quick print",
      columns: printer.columns,
    });
    await enqueueReceipt(HOUSEHOLD_ID, printer.id, "Smoke quick", quick, { ephemeral: true });
    const b3 = (await runDuePrintJobs(5)) > 0 ? transport.getLastPayload()?.length ?? 0 : 0;
    results.push({ step: "quick_print", ok: b3 > 40, bytes: b3 });
  } catch (e) {
    results.push({ step: "quick_print", ok: false, detail: String(e) });
  }

  try {
    const noteWithRaster = formatQuickPrintReceipt({
      template: "love",
      body: "Smoke photo line (1-bit strip via UI in production)",
      columns: printer.columns,
    });
    const b4 = await printStep("photo_print_slip", noteWithRaster);
    results.push({ step: "photo_print_slip", ok: b4 > 40, bytes: b4 });
  } catch (e) {
    results.push({ step: "photo_print_slip", ok: false, detail: String(e) });
  }

  try {
    const sent = await sendNoteToPartner({
      householdId: HOUSEHOLD_ID,
      senderId: owner.id,
      recipientId: partner.id,
      title: "Smoke partner",
      body: "Presence smoke — hope you're home",
      template: "love",
      requestIp: "192.168.1.42",
    });
    await runDuePrintJobs(5);
    const b5 = transport.getLastPayload()?.length ?? 0;
    results.push({
      step: "note_to_partner",
      ok: sent.printed && b5 > 40,
      bytes: b5,
      detail: `printed=${sent.printed} pushSent=${sent.pushSent}`,
    });
  } catch (e) {
    results.push({ step: "note_to_partner", ok: false, detail: String(e) });
  }

  try {
    const scheduledAt = new Date(Date.now() - 60_000);
    const note = await prisma.scheduledNote.create({
      data: {
        householdId: HOUSEHOLD_ID,
        authorId: owner.id,
        body: "Scheduled smoke note",
        recurrence: "ONCE",
        scheduledAt,
        doPrint: true,
        doPush: false,
      },
    });
    const due = scheduledNoteDue({
      recurrence: "ONCE",
      scheduledAt,
      yearlyMonth: null,
      yearlyDay: null,
      triggerTime: "09:00",
      timeZone: "America/Chicago",
      now: new Date(),
    });
    if (!due.due) throw new Error("schedule not due in test");
    const fired = await runScheduledNotes();
    await runDuePrintJobs(5);
    const b6 = transport.getLastPayload()?.length ?? 0;
    results.push({ step: "scheduled_note", ok: fired >= 1 && b6 > 40, bytes: b6 });
    await prisma.scheduledNote.delete({ where: { id: note.id } }).catch(() => undefined);
  } catch (e) {
    results.push({ step: "scheduled_note", ok: false, detail: String(e) });
  }

  await prisma.$disconnect();

  const summary = {
    fakePrinter: `127.0.0.1:${FAKE_PORT}`,
    results,
    allOk: results.every((r) => r.ok),
  };
  console.log(JSON.stringify(summary, null, 2));
  fs.mkdirSync("/opt/cursor/artifacts", { recursive: true });
  fs.writeFileSync("/opt/cursor/artifacts/smoke-e2e.json", JSON.stringify(summary, null, 2));
  if (!summary.allOk) process.exit(1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});