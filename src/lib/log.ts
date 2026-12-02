import fs from "node:fs";
import path from "node:path";

export type LogLevel = "info" | "warn" | "error";

export interface LogEntry {
  t: string;
  level: LogLevel;
  source: string;
  message: string;
  detail?: string;
}

const MAX_BYTES = 1_000_000;
const startedAt = new Date().toISOString();

function logDir(): string {
  return process.env.SLIPNOTE_LOG_DIR ?? "/data/logs";
}

/** Each process writes its own file so the app and the print worker never fight over one. */
function logFile(role = process.env.SLIPNOTE_PROCESS_ROLE ?? "app"): string {
  return path.join(logDir(), `${role}.log`);
}

/** Record an event: printed to the container log and kept on the data volume. Never throws. */
export function logEvent(level: LogLevel, source: string, message: string, detail?: string): void {
  const entry: LogEntry = { t: new Date().toISOString(), level, source, message, ...(detail ? { detail } : {}) };
  const line = `[${source}] ${message}${detail ? ` (${detail})` : ""}`;
  (level === "error" ? console.error : console.log)(line);
  try {
    fs.mkdirSync(logDir(), { recursive: true });
    const file = logFile();
    try {
      if (fs.statSync(file).size > MAX_BYTES) fs.renameSync(file, `${file}.1`);
    } catch {
      /* no file yet */
    }
    fs.appendFileSync(file, `${JSON.stringify(entry)}\n`);
  } catch {
    /* log folder not writable: the container log still has it */
  }
}

function readTail(file: string, bytes = 262_144): string {
  try {
    const fd = fs.openSync(file, "r");
    try {
      const size = fs.fstatSync(fd).size;
      const len = Math.min(size, bytes);
      const buf = Buffer.alloc(len);
      fs.readSync(fd, buf, 0, len, size - len);
      const text = buf.toString("utf8");
      // drop a partial first line when we started mid-file
      return size > len ? text.slice(text.indexOf("\n") + 1) : text;
    } finally {
      fs.closeSync(fd);
    }
  } catch {
    return "";
  }
}

function parse(text: string): LogEntry[] {
  const out: LogEntry[] = [];
  for (const line of text.split("\n")) {
    if (!line.trim()) continue;
    try {
      out.push(JSON.parse(line) as LogEntry);
    } catch {
      /* skip damaged line */
    }
  }
  return out;
}

/** Newest-first log lines from both the app and the print worker. */
export function readLog(limit = 300): LogEntry[] {
  const entries: LogEntry[] = [];
  for (const role of ["app", "worker"]) {
    const f = logFile(role);
    entries.push(...parse(readTail(`${f}.1`)), ...parse(readTail(f)));
  }
  entries.sort((a, b) => (a.t < b.t ? 1 : a.t > b.t ? -1 : 0));
  return entries.slice(0, limit);
}

export interface WorkerHeartbeat {
  pid: number;
  startedAt: string;
  lastTickAt: string;
  printMode: string;
}

/** Called by the print worker every cycle so the app can tell it is alive. */
export function writeWorkerHeartbeat(printMode: string): void {
  try {
    fs.mkdirSync(logDir(), { recursive: true });
    const hb: WorkerHeartbeat = { pid: process.pid, startedAt, lastTickAt: new Date().toISOString(), printMode };
    fs.writeFileSync(path.join(logDir(), "worker.json"), JSON.stringify(hb));
  } catch {
    /* not writable */
  }
}

export function readWorkerHeartbeat(): WorkerHeartbeat | null {
  try {
    return JSON.parse(fs.readFileSync(path.join(logDir(), "worker.json"), "utf8")) as WorkerHeartbeat;
  } catch {
    return null;
  }
}
