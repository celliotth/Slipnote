-- AlterTable
ALTER TABLE "HubSettings" ADD COLUMN     "cameraId" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "cameraSize" TEXT NOT NULL DEFAULT 'medium',
ADD COLUMN     "cameraUrl" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "doorbellAlerts" TEXT NOT NULL DEFAULT 'ring,person',
ADD COLUMN     "doorbellAlwaysOn" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "doorbellEnabled" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "HubNest" (
    "householdId" TEXT NOT NULL,
    "clientId" TEXT NOT NULL DEFAULT '',
    "clientSecretCiphertext" TEXT NOT NULL DEFAULT '',
    "projectId" TEXT NOT NULL DEFAULT '',
    "cloudProjectId" TEXT NOT NULL DEFAULT '',
    "tokenCiphertext" TEXT NOT NULL DEFAULT '',
    "deviceName" TEXT NOT NULL DEFAULT '',
    "deviceLabel" TEXT NOT NULL DEFAULT '',
    "webrtc" BOOLEAN NOT NULL DEFAULT true,
    "topic" TEXT NOT NULL DEFAULT '',
    "subscription" TEXT NOT NULL DEFAULT '',
    "lastEventId" TEXT NOT NULL DEFAULT '',
    "lastEventType" TEXT NOT NULL DEFAULT '',
    "lastEventAt" TIMESTAMP(3),
    "lastError" TEXT NOT NULL DEFAULT '',
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "HubNest_pkey" PRIMARY KEY ("householdId")
);

-- AddForeignKey
ALTER TABLE "HubNest" ADD CONSTRAINT "HubNest_householdId_fkey" FOREIGN KEY ("householdId") REFERENCES "Household"("id") ON DELETE CASCADE ON UPDATE CASCADE;

