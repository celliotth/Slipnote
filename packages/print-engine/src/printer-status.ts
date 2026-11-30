/** ESC/POS real-time status (DLE EOT n) — supported on many Epson-compatible printers. */

export const DLE = 0x10;
export const EOT = 0x04;

export type DleEotQuery = 1 | 2 | 3 | 4;

export function dleEotCommand(query: DleEotQuery): Buffer {
  return Buffer.from([DLE, EOT, query]);
}

export interface EscPosRealtimeStatus {
  /** Unable to reach printer / no response to status query */
  offline: boolean;
  /** Paper roll sensor reports empty or not present */
  paperOut: boolean;
  /** Near-end or low paper warning when distinguishable */
  paperLow: boolean;
  /** Printer did not return a valid status byte */
  unsupported: boolean;
}

/** Parse printer status byte (response to DLE EOT 1). Bit 3 = offline. */
export function parseRealtimePrinterStatus(byte: number): Pick<EscPosRealtimeStatus, "offline"> {
  return { offline: (byte & 0x08) !== 0 };
}

/** Parse paper roll sensor status byte (response to DLE EOT 4). */
export function parsePaperRollStatus(byte: number): Pick<EscPosRealtimeStatus, "paperOut" | "paperLow"> {
  const bits = (byte & 0x0c) >> 2;
  const alt = byte & 0x03;
  if (bits === 0 && alt === 0) return { paperOut: false, paperLow: false };
  if (bits === 3) return { paperOut: false, paperLow: true };
  if (bits === 1 || bits === 2) return { paperOut: true, paperLow: true };
  if (alt !== 0) return { paperOut: true, paperLow: true };
  return { paperOut: false, paperLow: false };
}

export function mergeEscPosStatus(
  printerByte: number | null,
  paperByte: number | null,
): EscPosRealtimeStatus {
  if (printerByte === null && paperByte === null) {
    return { offline: true, paperOut: false, paperLow: false, unsupported: true };
  }
  const offline = printerByte !== null ? parseRealtimePrinterStatus(printerByte).offline : false;
  const paper =
    paperByte !== null
      ? parsePaperRollStatus(paperByte)
      : { paperOut: false, paperLow: false };
  return {
    offline,
    paperOut: paper.paperOut,
    paperLow: paper.paperLow,
    unsupported: false,
  };
}