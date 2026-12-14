/**
 * The last few door-view failure reports from the family's screens, kept in memory only, so the
 * doorbell check can show what went wrong on the TV itself. A restart clears them.
 */
export interface DoorReport {
  at: string;
  screen: string;
  text: string;
}

const KEEP = 3;
const reports = new Map<string, DoorReport[]>();

export function addDoorReport(householdId: string, screen: string, text: string): void {
  const list = [{ at: new Date().toISOString(), screen, text }, ...(reports.get(householdId) ?? [])].slice(0, KEEP);
  reports.set(householdId, list);
}

export function doorReports(householdId: string): DoorReport[] {
  return reports.get(householdId) ?? [];
}
