CREATE TABLE "InboundEmailConfig" (
    "householdId" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "webhookSecretCiphertext" TEXT NOT NULL,
    "allowlist" TEXT NOT NULL DEFAULT '',
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "InboundEmailConfig_pkey" PRIMARY KEY ("householdId")
);

CREATE TABLE "InboundSmsConfig" (
    "householdId" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "webhookSecretCiphertext" TEXT NOT NULL,
    "allowlist" TEXT NOT NULL DEFAULT '',
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "InboundSmsConfig_pkey" PRIMARY KEY ("householdId")
);

ALTER TABLE "InboundEmailConfig" ADD CONSTRAINT "InboundEmailConfig_householdId_fkey" FOREIGN KEY ("householdId") REFERENCES "Household"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "InboundSmsConfig" ADD CONSTRAINT "InboundSmsConfig_householdId_fkey" FOREIGN KEY ("householdId") REFERENCES "Household"("id") ON DELETE CASCADE ON UPDATE CASCADE;