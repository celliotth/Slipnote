-- CreateEnum
CREATE TYPE "ScheduleRecurrence" AS ENUM ('ONCE', 'YEARLY');

-- CreateTable
CREATE TABLE "ScheduledNote" (
    "id" TEXT NOT NULL,
    "householdId" TEXT NOT NULL,
    "authorId" TEXT NOT NULL,
    "recipientId" TEXT,
    "title" TEXT,
    "body" TEXT NOT NULL,
    "template" TEXT NOT NULL DEFAULT 'love',
    "visibility" "Visibility" NOT NULL DEFAULT 'SHARED',
    "recurrence" "ScheduleRecurrence" NOT NULL DEFAULT 'ONCE',
    "scheduledAt" TIMESTAMP(3),
    "yearlyMonth" INTEGER,
    "yearlyDay" INTEGER,
    "triggerTime" TEXT NOT NULL DEFAULT '09:00',
    "doPrint" BOOLEAN NOT NULL DEFAULT true,
    "doPush" BOOLEAN NOT NULL DEFAULT false,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ScheduledNote_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ScheduledNoteFire" (
    "id" TEXT NOT NULL,
    "scheduledNoteId" TEXT NOT NULL,
    "fireKey" TEXT NOT NULL,
    "firedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ScheduledNoteFire_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ScheduledNoteFire_scheduledNoteId_fireKey_key" ON "ScheduledNoteFire"("scheduledNoteId", "fireKey");
CREATE INDEX "ScheduledNote_householdId_enabled_idx" ON "ScheduledNote"("householdId", "enabled");
CREATE INDEX "ScheduledNoteFire_scheduledNoteId_idx" ON "ScheduledNoteFire"("scheduledNoteId");