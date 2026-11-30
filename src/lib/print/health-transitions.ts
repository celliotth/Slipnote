export interface PrinterHealthSnapshot {
  offline: boolean;
  paperOut: boolean;
  paperLow: boolean;
}

export function healthChanged(
  prev: PrinterHealthSnapshot,
  next: PrinterHealthSnapshot,
): boolean {
  return (
    prev.offline !== next.offline ||
    prev.paperOut !== next.paperOut ||
    prev.paperLow !== next.paperLow
  );
}