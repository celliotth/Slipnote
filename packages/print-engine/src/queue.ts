import type { PrintTransport } from "./transport";

export interface QueuedPrintJob {
  id: string;
  payload: Buffer;
  label: string;
}

export interface QueueProcessorHooks {
  onStart?(job: QueuedPrintJob): void;
  onSuccess?(job: QueuedPrintJob): void;
  onFailure?(job: QueuedPrintJob, error: Error, willRetry: boolean): void;
}

export async function processPrintJob(
  transport: PrintTransport,
  job: QueuedPrintJob,
  hooks?: QueueProcessorHooks,
): Promise<void> {
  hooks?.onStart?.(job);
  try {
    // One connection only: a separate "probe" connection first hides the real error and
    // many receipt printers refuse a second connection opened right after the first.
    await transport.send(job.payload);
    hooks?.onSuccess?.(job);
  } catch (err) {
    const error = err instanceof Error ? err : new Error(String(err));
    hooks?.onFailure?.(job, error, true);
    throw error;
  }
}

export function backoffMs(attempt: number): number {
  return Math.min(60_000, 1000 * 2 ** attempt);
}