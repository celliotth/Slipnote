import type { SurpriseAccess } from "@prisma/client";

export type SurpriseAccessState =
  | { allowed: true }
  | { allowed: false; reason: "revoked" | "expired" | "locked" | "consumed" | "recipient_required" | "wrong_recipient" };

export interface SurpriseAccessInput {
  accessMode: SurpriseAccess;
  recipientId: string | null;
  unlockAt: Date | null;
  expiresAt: Date | null;
  oneTimeView: boolean;
  openCount: number;
  revokedAt: Date | null;
  viewerUserId: string | null;
  now: Date;
}

export function evaluateSurpriseAccess(input: SurpriseAccessInput): SurpriseAccessState {
  if (input.revokedAt) return { allowed: false, reason: "revoked" };
  if (input.expiresAt && input.now.getTime() > input.expiresAt.getTime()) {
    return { allowed: false, reason: "expired" };
  }
  if (input.unlockAt && input.now.getTime() < input.unlockAt.getTime()) {
    return { allowed: false, reason: "locked" };
  }
  if (input.oneTimeView && input.openCount >= 1) {
    return { allowed: false, reason: "consumed" };
  }
  if (input.accessMode === "RECIPIENT_ONLY") {
    if (!input.viewerUserId) return { allowed: false, reason: "recipient_required" };
    if (!input.recipientId || input.viewerUserId !== input.recipientId) {
      return { allowed: false, reason: "wrong_recipient" };
    }
  }
  return { allowed: true };
}