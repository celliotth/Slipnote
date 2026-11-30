export { BRAND } from "./brand";

export const DEFAULT_PRINTER_PORT = 9100;

export const PAPER_COLUMNS: Record<number, number[]> = {
  58: [32],
  80: [42, 48],
};

export function defaultColumnsForWidth(mm: number): number {
  if (mm <= 58) return 32;
  return 48;
}