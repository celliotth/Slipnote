-- CreateEnum
CREATE TYPE "CalendarSourceType" AS ENUM ('GOOGLE', 'ICS');

-- CreateTable
CREATE TABLE "CalendarSource" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "householdId" TEXT NOT NULL,
    "type" "CalendarSourceType" NOT NULL,
    "label" TEXT NOT NULL,
    "visibility" "Visibility" NOT NULL DEFAULT 'SHARED',
    "secretCiphertext" TEXT NOT NULL,
    "lastSyncAt" TIMESTAMP(3),
    "syncError" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CalendarSource_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CalendarEventCache" (
    "id" TEXT NOT NULL,
    "sourceId" TEXT NOT NULL,
    "externalUid" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "location" TEXT,
    "startAt" TIMESTAMP(3) NOT NULL,
    "endAt" TIMESTAMP(3) NOT NULL,
    "allDay" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "CalendarEventCache_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "CalendarSource_householdId_idx" ON "CalendarSource"("householdId");

-- CreateIndex
CREATE INDEX "CalendarSource_userId_idx" ON "CalendarSource"("userId");

-- CreateIndex
CREATE INDEX "CalendarEventCache_startAt_idx" ON "CalendarEventCache"("startAt");

-- CreateIndex
CREATE INDEX "CalendarEventCache_sourceId_idx" ON "CalendarEventCache"("sourceId");

-- CreateIndex
CREATE UNIQUE INDEX "CalendarEventCache_sourceId_externalUid_key" ON "CalendarEventCache"("sourceId", "externalUid");

-- AddForeignKey
ALTER TABLE "CalendarSource" ADD CONSTRAINT "CalendarSource_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CalendarEventCache" ADD CONSTRAINT "CalendarEventCache_sourceId_fkey" FOREIGN KEY ("sourceId") REFERENCES "CalendarSource"("id") ON DELETE CASCADE ON UPDATE CASCADE;