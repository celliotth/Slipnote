import { BRAND } from "./brand";

/** Runtime configuration — env-driven, portable across Docker / desktop / Pi */
export const appConfig = {
  brand: BRAND,
  /** Public URL for PWA (optional) */
  publicUrl: process.env.SLIPNOTE_PUBLIC_URL ?? "",
  /** Session secret — required in production */
  sessionSecret:
    process.env.SLIPNOTE_SESSION_SECRET ??
    process.env.SESSION_SECRET ??
    "dev-only-change-me",
  /** Print worker mode: embedded in app process or separate container */
  printWorkerEnabled: process.env.SLIPNOTE_PRINT_WORKER !== "false",
  /** Dev/test print sink: `tcp` | `file` | `disabled` */
  printDevMode: (process.env.SLIPNOTE_PRINT_DEV_MODE ?? "disabled") as
    | "tcp"
    | "file"
    | "disabled",
  printDevFilePath:
    process.env.SLIPNOTE_PRINT_DEV_FILE ?? "/data/print-dev.bin",
  /** Login rate limit: max attempts per window */
  loginRateLimitMax: Number(process.env.SLIPNOTE_LOGIN_RATE_MAX ?? "10"),
  loginRateLimitWindowMs: Number(
    process.env.SLIPNOTE_LOGIN_RATE_WINDOW_MS ?? "900000",
  ),
  databaseUrl: process.env.DATABASE_URL ?? "",
  /** Delete ephemeral quick-print payload files after successful print (default on). */
  purgeEphemeralPrintPayloads:
    process.env.SLIPNOTE_PRINT_PURGE_EPHEMERAL !== "false",
} as const;