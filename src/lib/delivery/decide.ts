export type DeliveryMode = "AUTO" | "PRINT_NOTIFY" | "PHONE_ONLY";
export type HomeAway = "HOME" | "AWAY";
export type SendOverride = "FORCE_PRINT" | "PHONE_ONLY";

export interface DeliveryDecisionInput {
  recipientMode: DeliveryMode;
  recipientHomeAway: HomeAway;
  senderOverride?: SendOverride | null;
}

export interface DeliveryDecision {
  print: boolean;
  pushKind: "printer_hint" | "full_content";
  notify: boolean;
}

export function decideNoteDelivery(input: DeliveryDecisionInput): DeliveryDecision {
  if (input.senderOverride === "FORCE_PRINT") {
    return { print: true, pushKind: "printer_hint", notify: true };
  }
  if (input.senderOverride === "PHONE_ONLY") {
    return { print: false, pushKind: "full_content", notify: true };
  }

  switch (input.recipientMode) {
    case "PRINT_NOTIFY":
      return { print: true, pushKind: "printer_hint", notify: true };
    case "PHONE_ONLY":
      return { print: false, pushKind: "full_content", notify: true };
    case "AUTO":
    default:
      if (input.recipientHomeAway === "HOME") {
        return { print: true, pushKind: "printer_hint", notify: true };
      }
      return { print: false, pushKind: "full_content", notify: true };
  }
}

export function effectiveHomeAway(input: {
  detectedHome: boolean;
  manualHomeAway: HomeAway | null;
  manualUntil: Date | null;
  staleMinutes: number;
  lastHomeHeartbeatAt: Date | null;
  now?: Date;
}): HomeAway {
  const now = input.now ?? new Date();
  if (input.manualHomeAway && input.manualUntil && input.manualUntil > now) {
    return input.manualHomeAway;
  }
  if (
    input.lastHomeHeartbeatAt &&
    now.getTime() - input.lastHomeHeartbeatAt.getTime() <= input.staleMinutes * 60_000
  ) {
    return "HOME";
  }
  return input.detectedHome ? "HOME" : "AWAY";
}