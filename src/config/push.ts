export const pushConfig = {
  get vapidPublicKey() {
    return process.env.SLIPNOTE_VAPID_PUBLIC_KEY?.trim() ?? "";
  },
  get vapidPrivateKey() {
    return process.env.SLIPNOTE_VAPID_PRIVATE_KEY?.trim() ?? "";
  },
  get vapidSubject() {
    return (
      process.env.SLIPNOTE_VAPID_SUBJECT?.trim() ||
      process.env.SLIPNOTE_PUBLIC_URL?.trim() ||
      "mailto:owner@home.local"
    );
  },
  get enabled() {
    return Boolean(this.vapidPublicKey && this.vapidPrivateKey);
  },
};