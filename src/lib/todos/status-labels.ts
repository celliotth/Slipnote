export type BoardStatus = "TODO" | "IN_PROGRESS" | "ON_HOLD" | "DONE";

export const BOARD_STATUSES: BoardStatus[] = [
  "TODO",
  "IN_PROGRESS",
  "ON_HOLD",
  "DONE",
];

export const BOARD_STATUS_LABELS: Record<BoardStatus, string> = {
  TODO: "To Do",
  IN_PROGRESS: "In Progress",
  ON_HOLD: "On Hold",
  DONE: "Done",
};

export function isCompleteStatus(status: BoardStatus): boolean {
  return status === "DONE";
}