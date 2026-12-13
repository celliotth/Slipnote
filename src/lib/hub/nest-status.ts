import type { NestRow } from "./nest";

/** What the settings page may know about the Nest connection (never a secret or token). */
export function nestStatus(row: NestRow) {
  return {
    clientId: row.clientId,
    clientSecretSet: row.clientSecretCiphertext !== "",
    projectId: row.projectId,
    cloudProjectId: row.cloudProjectId,
    signedIn: row.tokenCiphertext !== "",
    deviceLabel: row.deviceLabel,
    hasDoorbell: row.deviceName !== "",
    /** False for older Nest cameras whose live video a browser can't show (alerts still work). */
    liveVideo: row.webrtc,
    topic: row.topic,
    eventsReady: row.subscription !== "",
    lastEventType: row.lastEventType,
    lastEventAt: row.lastEventAt,
    lastError: row.lastError,
  };
}
