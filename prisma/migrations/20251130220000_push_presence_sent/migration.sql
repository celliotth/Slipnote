-- CreateEnum
CREATE TYPE "DeliveryMode" AS ENUM ('AUTO', 'PRINT_NOTIFY', 'PHONE_ONLY');
CREATE TYPE "HomeAway" AS ENUM ('HOME', 'AWAY');
CREATE TYPE "SendOverride" AS ENUM ('FORCE_PRINT', 'PHONE_ONLY');

-- AlterTable
ALTER TABLE "Household" ADD COLUMN     "homeCidrs" TEXT NOT NULL DEFAULT '192.168.0.0/16,10.0.0.0/8,172.16.0.0/12',
ADD COLUMN     "homePublicIps" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "presenceStaleMinutes" INTEGER NOT NULL DEFAULT 15,
ADD COLUMN     "homeassistantWebhookUrl" TEXT;

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "deliveryMode" "DeliveryMode" NOT NULL DEFAULT 'AUTO';

-- CreateTable
CREATE TABLE "UserPresence" (
    "userId" TEXT NOT NULL,
    "homeAway" "HomeAway" NOT NULL DEFAULT 'AWAY',
    "lastHomeHeartbeatAt" TIMESTAMP(3),
    "lastSeenIp" TEXT,
    "manualHomeAway" "HomeAway",
    "manualUntil" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "UserPresence_pkey" PRIMARY KEY ("userId")
);

-- CreateTable
CREATE TABLE "PushSubscription" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "endpoint" TEXT NOT NULL,
    "p256dh" TEXT NOT NULL,
    "auth" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PushSubscription_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SentNote" (
    "id" TEXT NOT NULL,
    "householdId" TEXT NOT NULL,
    "senderId" TEXT NOT NULL,
    "recipientId" TEXT NOT NULL,
    "title" TEXT,
    "body" TEXT NOT NULL,
    "template" TEXT NOT NULL DEFAULT 'love',
    "deliveryOverride" "SendOverride",
    "printed" BOOLEAN NOT NULL DEFAULT false,
    "readAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SentNote_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "PushSubscription_endpoint_key" ON "PushSubscription"("endpoint");
CREATE INDEX "PushSubscription_userId_idx" ON "PushSubscription"("userId");
CREATE INDEX "SentNote_recipientId_createdAt_idx" ON "SentNote"("recipientId", "createdAt");
CREATE INDEX "SentNote_householdId_idx" ON "SentNote"("householdId");

-- AddForeignKey
ALTER TABLE "UserPresence" ADD CONSTRAINT "UserPresence_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PushSubscription" ADD CONSTRAINT "PushSubscription_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SentNote" ADD CONSTRAINT "SentNote_senderId_fkey" FOREIGN KEY ("senderId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SentNote" ADD CONSTRAINT "SentNote_recipientId_fkey" FOREIGN KEY ("recipientId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;