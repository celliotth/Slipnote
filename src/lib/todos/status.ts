import type { TodoStatus } from "@prisma/client";

export { BOARD_STATUSES, BOARD_STATUS_LABELS, isCompleteStatus } from "./status-labels";

/** Map legacy migration: done=true → Done, else To Do. */
export function statusFromLegacyDone(done: boolean): TodoStatus {
  return done ? "DONE" : "TODO";
}

export function isItemComplete(status: TodoStatus): boolean {
  return status === "DONE";
}

export function itemDoneForPrint(status: TodoStatus): boolean {
  return status === "DONE";
}