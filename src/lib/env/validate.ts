const WEAK_SECRETS = new Set([
  "dev-only-change-me",
  "changeme",
  "slipnote",
  "secret",
  "password",
]);

export function validateSlipnoteEnv(): void {
  const nodeEnv = process.env.NODE_ENV ?? "development";
  const secret =
    process.env.SLIPNOTE_SESSION_SECRET ?? process.env.SESSION_SECRET ?? "";

  if (nodeEnv === "production") {
    if (!secret || secret.length < 32) {
      throw new Error(
        "SLIPNOTE_SESSION_SECRET must be set to at least 32 characters in production",
      );
    }
    if (WEAK_SECRETS.has(secret.toLowerCase())) {
      throw new Error("SLIPNOTE_SESSION_SECRET is too weak for production");
    }
  }

  if (nodeEnv === "development" && !secret) {
    console.warn("[slipnote] SLIPNOTE_SESSION_SECRET unset — using dev fallback");
  }
}