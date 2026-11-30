import type { Prisma } from "@prisma/client";
import type { Visibility } from "@prisma/client";

export function canReadNote(
  note: { visibility: Visibility; authorId: string },
  userId: string,
): boolean {
  return note.visibility === "SHARED" || note.authorId === userId;
}

export function canReadList(
  list: { visibility: Visibility; ownerUserId: string | null },
  userId: string,
): boolean {
  return list.visibility === "SHARED" || list.ownerUserId === userId;
}

/** Prisma filter: household notes visible to this user (feed + search). */
export function noteWhereVisibleToUser(
  householdId: string,
  userId: string,
): Prisma.NoteWhereInput {
  return {
    householdId,
    OR: [{ visibility: "SHARED" }, { visibility: "PRIVATE", authorId: userId }],
  };
}

export function listWhereVisibleToUser(
  householdId: string,
  userId: string,
): Prisma.TodoListWhereInput {
  return {
    householdId,
    OR: [{ visibility: "SHARED" }, { visibility: "PRIVATE", ownerUserId: userId }],
  };
}

export function itemVisibleListWhere(
  householdId: string,
  userId: string,
): Prisma.TodoItemWhereInput {
  return { list: listWhereVisibleToUser(householdId, userId) };
}