-- CreateEnum
CREATE TYPE "SurpriseAccess" AS ENUM ('RECIPIENT_ONLY', 'LINK_ANYONE');

-- CreateTable
CREATE TABLE "SurpriseNote" (
    "id" TEXT NOT NULL,
    "householdId" TEXT NOT NULL,
    "senderId" TEXT NOT NULL,
    "recipientId" TEXT,
    "tokenLookup" TEXT NOT NULL,
    "revealTokenCiphertext" TEXT NOT NULL,
    "bodyCiphertext" TEXT NOT NULL,
    "template" TEXT NOT NULL DEFAULT 'love',
    "teaser" TEXT NOT NULL DEFAULT 'Scan me ❤️',
    "accessMode" "SurpriseAccess" NOT NULL DEFAULT 'LINK_ANYONE',
    "unlockAt" TIMESTAMP(3),
    "expiresAt" TIMESTAMP(3),
    "oneTimeView" BOOLEAN NOT NULL DEFAULT false,
    "openedAt" TIMESTAMP(3),
    "openCount" INTEGER NOT NULL DEFAULT 0,
    "revokedAt" TIMESTAMP(3),
    "printedAt" TIMESTAMP(3),
    "scheduledNoteId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SurpriseNote_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "SurpriseNote_tokenLookup_key" ON "SurpriseNote"("tokenLookup");
CREATE UNIQUE INDEX "SurpriseNote_scheduledNoteId_key" ON "SurpriseNote"("scheduledNoteId");
CREATE INDEX "SurpriseNote_senderId_idx" ON "SurpriseNote"("senderId");
CREATE INDEX "SurpriseNote_householdId_idx" ON "SurpriseNote"("householdId");
